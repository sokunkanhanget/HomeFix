import { randomBytes, scrypt as scryptCallback, createHash, timingSafeEqual } from "node:crypto";
import { promisify } from "node:util";
import { Router } from "express";
import { issueAuthToken } from "../utils/authToken.js";
import { pool } from "../config/database.js";
import { ACTIVITY, ENTITY, recordActivity } from "../services/activityLogService.js";

const scrypt = promisify(scryptCallback);
const SESSION_COOKIE = "homefix_session";
const ONE_DAY = 24 * 60 * 60 * 1000;

export async function initializeAuthSchema() {
  await pool.query(`
    CREATE TABLE IF NOT EXISTS users (
      id BIGSERIAL PRIMARY KEY,
      name TEXT NOT NULL,
      email TEXT NOT NULL UNIQUE,
      phone TEXT,
      password_hash TEXT NOT NULL,
      role TEXT NOT NULL DEFAULT 'customer',
      created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
    );
    CREATE UNIQUE INDEX IF NOT EXISTS users_email_normalized_unique ON users (LOWER(BTRIM(email)));

    CREATE TABLE IF NOT EXISTS user_sessions (
      token_hash TEXT PRIMARY KEY,
      user_id BIGINT NOT NULL REFERENCES users(id) ON DELETE CASCADE,
      expires_at TIMESTAMPTZ NOT NULL,
      created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
    );
    CREATE INDEX IF NOT EXISTS user_sessions_expires_at_idx ON user_sessions (expires_at);

    CREATE TABLE IF NOT EXISTS customers (
      user_id BIGINT PRIMARY KEY REFERENCES users(id) ON DELETE CASCADE,
      created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
      updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
    );
  `);
}

function normalizeEmail(value) {
  return typeof value === "string" ? value.trim().toLowerCase() : "";
}

function isValidEmail(email) {
  return /^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email);
}

function hashSessionToken(token) {
  return createHash("sha256").update(token).digest("hex");
}

async function hashPassword(password) {
  const salt = randomBytes(16);
  const derivedKey = await scrypt(password, salt, 64);
  return `scrypt:${salt.toString("hex")}:${derivedKey.toString("hex")}`;
}

async function verifyPassword(password, storedHash) {
  const [algorithm, saltHex, keyHex] = storedHash.split(":");
  if (algorithm !== "scrypt" || !saltHex || !keyHex) return false;

  const expected = Buffer.from(keyHex, "hex");
  const actual = await scrypt(password, Buffer.from(saltHex, "hex"), expected.length);
  return actual.length === expected.length && timingSafeEqual(actual, expected);
}

function getTokenLifetime(rememberMe) {
  const configuredLifetime = process.env.AUTH_TOKEN_EXPIRES_IN_SECONDS;
  const lifetime = configuredLifetime === undefined ? ONE_DAY / 1000 : Number(configuredLifetime);
  const maximumLifetime = 30 * ONE_DAY / 1000;
  if (!Number.isSafeInteger(lifetime) || lifetime < 1 || lifetime > maximumLifetime) {
    throw new Error("AUTH_TOKEN_EXPIRES_IN_SECONDS must be a whole number from 1 to 2592000.");
  }
  return rememberMe ? maximumLifetime : lifetime;
}

async function createSession(database, userId, role, response, rememberMe = false) {
  const lifetime = getTokenLifetime(rememberMe);
  const token = issueAuthToken(
    { id: userId, role },
    process.env.AUTH_TOKEN_SECRET,
    lifetime,
  );
  const maxAge = lifetime * 1000;
  const expiresAt = new Date(Date.now() + maxAge);

  await database.query("DELETE FROM user_sessions WHERE expires_at <= NOW()");
  // Only an active account gets a session. FOR SHARE waits for an
  // administrator who is deactivating this user at the same moment, so a login
  // can never leave a session behind for a deactivated account.
  await database.query(
    `INSERT INTO user_sessions (token_hash, user_id, expires_at)
     SELECT $1, users.id, $3 FROM users WHERE users.id = $2 AND users.is_active FOR SHARE`,
    [hashSessionToken(token), userId, expiresAt],
  );

  response.cookie(SESSION_COOKIE, token, {
    httpOnly: true,
    sameSite: "lax",
    secure: process.env.NODE_ENV === "production",
    path: "/",
    maxAge,
  });
  return token;
}

export function createAuthRouter(database = pool) {
  const router = Router();

  router.post("/register", async (request, response) => {
    const name = typeof request.body?.name === "string" ? request.body.name.trim() : "";
    const email = normalizeEmail(request.body?.email);
    const phone = typeof request.body?.phone === "string" ? request.body.phone.trim() : "";
    const password = typeof request.body?.password === "string" ? request.body.password : "";
    const role = request.body?.role === undefined ? "customer" : request.body.role;

    if (!name || !email || !password) {
      return response.status(400).json({ message: "Name, email, and password are required." });
    }
    if (!["customer", "owner"].includes(role)) {
      return response.status(400).json({ message: "Account type must be customer or shop owner." });
    }
    if (name.length > 120 || email.length > 254 || phone.length > 40) {
      return response.status(400).json({ message: "One or more fields are too long." });
    }
    if (!isValidEmail(email)) {
      return response.status(400).json({ message: "Please enter a valid email address." });
    }
    if (password.length < 8 || password.length > 128 || !/[A-Za-z]/.test(password) || !/[0-9]/.test(password)) {
      return response.status(400).json({ message: "Password must contain 8–128 characters, including a letter and a number." });
    }

    try {
      const passwordHash = await hashPassword(password);
      const result = await database.query(
        `INSERT INTO users (name, email, phone, password_hash, role)
         VALUES ($1, $2, $3, $4, $5)
         RETURNING id, name, email, phone, role`,
        [name, email, phone || null, passwordHash, role],
      );
      const user = result.rows[0];
      const token = await createSession(database, user.id, user.role, response);
      await recordActivity(database, {
        actor: user,
        action: ACTIVITY.USER_REGISTERED,
        entityType: ENTITY.USER,
        entityId: user.id,
        details: { email: user.email, role: user.role },
      });
      return response.status(201).json({ message: "Your account has been created.", token, user });
    } catch (error) {
      if (error.code === "23505") {
        return response.status(409).json({ message: "An account with this email already exists. Please log in." });
      }
      console.error("Registration failed:", error);
      return response.status(500).json({ message: "Could not create your account. Please try again." });
    }
  });

  router.post("/login", async (request, response) => {
    const email = normalizeEmail(request.body?.email);
    const password = typeof request.body?.password === "string" ? request.body.password : "";
    const rememberMe = request.body?.rememberMe === true;

    if (!email || !password) {
      return response.status(400).json({ message: "Please enter your email and password." });
    }
    if (!isValidEmail(email) || password.length > 128) {
      return response.status(401).json({ message: "Email or password is incorrect." });
    }

    try {
      const result = await database.query(
        "SELECT id, name, email, phone, role, password_hash, is_active FROM users WHERE email = $1",
        [email],
      );
      const user = result.rows[0];
      if (!user || !(await verifyPassword(password, user.password_hash))) {
        return response.status(401).json({ message: "Email or password is incorrect." });
      }
      // Checked after the password, so this never reveals which emails exist.
      if (user.is_active === false) {
        return response.status(403).json({
          message: "This account has been deactivated. Please contact HomeFix support.",
          code: "ACCOUNT_DEACTIVATED",
        });
      }
      delete user.is_active;

      const token = await createSession(database, user.id, user.role, response, rememberMe);
      delete user.password_hash;
      return response.json({ message: "You are now logged in.", token, user });
    } catch (error) {
      console.error("Login failed:", error);
      return response.status(500).json({ message: "Could not log in. Please try again." });
    }
  });

  // Ends the current session on the server and clears the cookie. Always
  // succeeds, so the browser can log out even if the session already expired.
  router.post("/logout", async (request, response) => {
    const cookie = (request.headers.cookie || "").split(";")
      .map((item) => item.trim())
      .find((item) => item.startsWith(`${SESSION_COOKIE}=`));
    let token = "";
    try {
      token = cookie ? decodeURIComponent(cookie.slice(SESSION_COOKIE.length + 1)) : "";
    } catch { /* malformed cookie: nothing to delete */ }

    if (token) {
      try {
        await database.query("DELETE FROM user_sessions WHERE token_hash = $1", [hashSessionToken(token)]);
      } catch (error) {
        console.error("Logout could not delete the session:", error.code || error.name);
      }
    }
    response.clearCookie(SESSION_COOKIE, {
      httpOnly: true,
      sameSite: "lax",
      secure: process.env.NODE_ENV === "production",
      path: "/",
    });
    return response.json({ message: "You have been logged out." });
  });

  return router;
}

export default createAuthRouter();
