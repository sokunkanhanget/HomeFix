import assert from "node:assert/strict";
import { createHash } from "node:crypto";
import { mkdtemp, rm } from "node:fs/promises";
import { tmpdir } from "node:os";
import path from "node:path";
import { after, before, test } from "node:test";
import { Router } from "express";
import { PGlite } from "@electric-sql/pglite";
import { createApp } from "../app.js";
import { runMigrations } from "../db/migrator.js";
import { issueAuthToken } from "../utils/authToken.js";
import { createAdminRouter } from "./admin.js";
import { createAuthRouter } from "./auth.js";
import { createRepairRequestsRouter } from "./repairRequests.js";
import { createShopRouter } from "./shops.js";
import { createUsersRouter } from "./users.js";

// HF-90 administrator APIs, end to end against the migrated schema in PGlite
// (real PostgreSQL in memory). Users are created through the real register
// route so login and deactivation are tested with real passwords and sessions.
const secret = "admin-management-test-secret-at-least-32-characters";
const password = "Password123";
let db;
let server;
let base;
let uploads;
const cookies = {};
const ids = {};

async function call(who, method, route, body) {
  const headers = cookies[who] ? { Cookie: cookies[who] } : {};
  let payload;
  if (body instanceof FormData) payload = body;
  else if (body !== undefined) {
    headers["Content-Type"] = "application/json";
    payload = JSON.stringify(body);
  }
  const response = await fetch(base + route, { method, headers, body: payload });
  const text = await response.text();
  return { status: response.status, body: text ? JSON.parse(text) : null, headers: response.headers };
}

async function sessionFor(id, role) {
  const token = issueAuthToken({ id: String(id), role }, secret, 300);
  await db.query(
    "INSERT INTO user_sessions (token_hash, user_id, expires_at) VALUES ($1, $2, NOW() + INTERVAL '5 minutes')",
    [createHash("sha256").update(token).digest("hex"), id],
  );
  return `homefix_session=${token}`;
}

async function register(key, name, email, phone) {
  const result = await call(null, "POST", "/auth/register", { name, email, phone, password });
  assert.equal(result.status, 201, JSON.stringify(result.body));
  ids[key] = String(result.body.user.id);
  cookies[key] = result.headers.get("set-cookie").split(";")[0];
}

const login = (email, pass = password) => call(null, "POST", "/auth/login", { email, password: pass });

let requestCount = 0;
function repairRequestForm(shopId) {
  requestCount += 1;
  const form = new FormData();
  const tomorrow = new Date(Date.now() + 24 * 60 * 60 * 1000).toISOString().slice(0, 10);
  for (const [key, value] of Object.entries({
    requestId: `admin-test-${requestCount}`, shopId, category: "Air Conditioner", problemDescription: "Not cooling.",
    contactName: "Sok Dara", contactPhone: "012345678", location: "Street 271", serviceType: "Home visit",
    appointmentDate: tomorrow, appointmentTime: "Morning (8:00 – 12:00)", priority: "regular",
  })) form.append(key, value);
  return form;
}

before(async () => {
  process.env.AUTH_TOKEN_SECRET = secret;
  db = new PGlite();
  const client = {
    async query(sql, values) {
      if (values) return db.query(sql, values);
      return (await db.exec(sql)).at(-1) ?? { rows: [] };
    },
    release() {},
  };
  const database = { query: client.query, connect: async () => client };
  await runMigrations(database, { logger: { log() {} } });

  const api = Router();
  api.use("/auth", createAuthRouter(database));
  api.use("/shops", createShopRouter(database));
  api.use("/users", createUsersRouter(database));
  api.use("/admin", createAdminRouter(database));
  uploads = await mkdtemp(path.join(tmpdir(), "homefix-admin-"));
  api.use("/repair-requests", createRepairRequestsRouter(database, uploads));
  server = createApp({ router: api }).listen(0, "127.0.0.1");
  await new Promise((resolve) => server.once("listening", resolve));
  base = `http://127.0.0.1:${server.address().port}/api`;

  await register("admin", "Platform Admin", "admin@example.com", "010000000");
  await db.query("UPDATE users SET role = 'admin' WHERE id = $1", [ids.admin]);
  cookies.admin = await sessionFor(ids.admin, "admin");
  await register("dara", "Sok Dara", "dara@example.com", "012345678");
  await register("vanna", "Chan Vanna", "vanna@homefix.example", "098765432");
  await register("owner", "Shop Owner", "owner@example.com", "011222333");
  await db.query("UPDATE users SET role = 'owner' WHERE id = $1", [ids.owner]);
  cookies.owner = await sessionFor(ids.owner, "owner");
  await register("owner2", "Second Owner", "owner2@example.com", "011444555");
  await db.query("UPDATE users SET role = 'owner' WHERE id = $1", [ids.owner2]);
  cookies.owner2 = await sessionFor(ids.owner2, "owner");
});

after(async () => {
  await new Promise((resolve) => server.close(resolve));
  await db.close();
  await rm(uploads, { recursive: true, force: true });
});

test("only administrators can use the admin APIs", async () => {
  const routes = [
    ["GET", "/admin/users"], ["GET", `/admin/users/${ids.dara}`],
    ["PATCH", `/admin/users/${ids.dara}/status`, { active: false }],
    ["GET", "/admin/shop-registrations?status=pending"],
    ["PATCH", "/admin/shop-registrations/1", { status: "approved" }],
  ];
  for (const [method, route, body] of routes) {
    assert.equal((await call(null, method, route, body)).status, 401, `anonymous ${method} ${route}`);
    for (const who of ["dara", "owner"]) {
      const result = await call(who, method, route, body);
      assert.equal(result.status, 403, `${who} ${method} ${route}`);
      assert.equal(result.body.code, "FORBIDDEN");
    }
  }
  const { rows: [dara] } = await db.query("SELECT is_active FROM users WHERE id = $1", [ids.dara]);
  assert.equal(dara.is_active, true, "the refused request changed nothing");
});

test("administrators can list registered users, newest first, without passwords", async () => {
  const { status, body } = await call("admin", "GET", "/admin/users?limit=100");

  assert.equal(status, 200);
  assert.deepEqual(body.data.map((user) => user.email), [
    "owner2@example.com", "owner@example.com", "vanna@homefix.example", "dara@example.com", "admin@example.com",
  ]);
  assert.deepEqual(Object.keys(body.data[0]).sort(), [
    "createdAt", "deactivatedAt", "email", "id", "isActive", "name", "phone", "role", "status", "updatedAt",
  ]);
  assert.doesNotMatch(JSON.stringify(body), /password|scrypt/i);
  assert.deepEqual(body.pagination, { page: 1, limit: 100, total: 5, totalPages: 1 });

  const pageTwo = await call("admin", "GET", "/admin/users?page=2&limit=2");
  assert.deepEqual(pageTwo.body.data.map((user) => user.name), ["Chan Vanna", "Sok Dara"]);
  assert.deepEqual(pageTwo.body.pagination, { page: 2, limit: 2, total: 5, totalPages: 3 });
});

test("administrators can search users by name, email or phone, and filter by role and status", async () => {
  const emails = async (query) => (await call("admin", "GET", `/admin/users${query}`)).body.data.map((user) => user.email);

  assert.deepEqual(await emails("?search=sok%20DARA"), ["dara@example.com"]);
  assert.deepEqual(await emails("?search=homefix.example"), ["vanna@homefix.example"]);
  assert.deepEqual(await emails("?search=098765"), ["vanna@homefix.example"]);
  assert.deepEqual(await emails("?search=owner"), ["owner2@example.com", "owner@example.com"]);
  assert.deepEqual(await emails("?search=%25"), [], "% is plain text, not a wildcard");
  assert.deepEqual(await emails("?role=admin"), ["admin@example.com"]);
  assert.deepEqual(await emails("?role=owner&search=second"), ["owner2@example.com"]);
  assert.deepEqual((await emails("?status=active")).length, 5);
  assert.deepEqual(await emails("?status=inactive"), []);

  const empty = await call("admin", "GET", "/admin/users?search=nobody-matches-this");
  assert.equal(empty.status, 200);
  assert.deepEqual(empty.body.data, []);
  assert.equal(empty.body.pagination.total, 0);

  for (const [query, field] of [
    ["?role=superuser", "role"], ["?status=banned", "status"], [`?search=${"a".repeat(101)}`, "search"],
    ["?search=a&search=b", "search"], ["?limit=500", "limit"], ["?password=x", "password"],
  ]) {
    const result = await call("admin", "GET", `/admin/users${query}`);
    assert.equal(result.status, 400, query);
    assert.equal(result.body.code, "VALIDATION_ERROR", query);
    assert.equal(typeof result.body.errors[field], "string", query);
  }
});

test("administrators can view user details", async () => {
  await call("owner", "POST", "/shops/registrations", { name: "CoolTech AC Service", category: "Air Conditioner", address: "Street 516" });

  const { status, body } = await call("admin", "GET", `/admin/users/${ids.owner}`);

  assert.equal(status, 200);
  assert.equal(body.data.email, "owner@example.com");
  assert.equal(body.data.role, "owner");
  assert.equal(body.data.status, "active");
  assert.equal(body.data.activeSessions, 2, "the registration session and the test session");
  assert.equal(body.data.repairRequestCount, 0);
  assert.deepEqual(body.data.shopRegistration, {
    id: body.data.shopRegistration.id, name: "CoolTech AC Service", category: "Air Conditioner", status: "pending", rejectionReason: null,
  });
  assert.deepEqual(body.data.recentActivity.map((entry) => entry.action), ["shop.registration_submitted", "user.registered"]);
  assert.doesNotMatch(JSON.stringify(body), /password|scrypt|token/i);

  assert.equal((await call("admin", "GET", "/admin/users/999999")).status, 404);
  assert.equal((await call("admin", "GET", "/admin/users/abc")).status, 404);
});

test("deactivating an account logs the user out and blocks login; activating restores it", async () => {
  assert.equal((await login("dara@example.com")).status, 200, "can log in before");
  assert.equal((await call("dara", "GET", "/users/me")).status, 200);

  const deactivated = await call("admin", "PATCH", `/admin/users/${ids.dara}/status`, { active: false, reason: "Repeated fake bookings." });
  assert.equal(deactivated.status, 200, JSON.stringify(deactivated.body));
  assert.equal(deactivated.body.data.status, "inactive");
  assert.equal(deactivated.body.data.sessionsEnded, 2);
  assert.ok(deactivated.body.data.deactivatedAt);

  assert.equal((await call("dara", "GET", "/users/me")).status, 401, "existing session no longer works");
  const blocked = await login("dara@example.com");
  assert.equal(blocked.status, 403);
  assert.equal(blocked.body.code, "ACCOUNT_DEACTIVATED");
  assert.equal(blocked.headers.get("set-cookie"), null);
  const wrongPassword = await login("dara@example.com", "WrongPassword1");
  assert.equal(wrongPassword.status, 401, "a wrong password does not reveal the account status");
  const { rows: [sessions] } = await db.query("SELECT COUNT(*)::int AS count FROM user_sessions WHERE user_id = $1", [ids.dara]);
  assert.equal(sessions.count, 0);

  const listed = await call("admin", "GET", "/admin/users?status=inactive");
  assert.deepEqual(listed.body.data.map((user) => user.email), ["dara@example.com"]);
  assert.equal((await call("admin", "PATCH", `/admin/users/${ids.dara}/status`, { active: false })).status, 409);

  const activated = await call("admin", "PATCH", `/admin/users/${ids.dara}/status`, { active: true });
  assert.equal(activated.status, 200);
  assert.equal(activated.body.data.status, "active");
  assert.equal(activated.body.data.deactivatedAt, null);
  assert.equal((await login("dara@example.com")).status, 200, "can log in again");
  assert.equal((await call("admin", "PATCH", `/admin/users/${ids.dara}/status`, { active: true })).status, 409);
});

test("an administrator cannot deactivate their own account, and invalid changes are rejected", async () => {
  const self = await call("admin", "PATCH", `/admin/users/${ids.admin}/status`, { active: false });
  assert.equal(self.status, 409);
  assert.equal(self.body.message, "You cannot deactivate your own account.");

  for (const body of [{}, { active: "false" }, { active: false, reason: 5 }, { active: false, reason: "x".repeat(501) }, { active: false, role: "admin" }]) {
    const result = await call("admin", "PATCH", `/admin/users/${ids.vanna}/status`, body);
    assert.equal(result.status, 400, JSON.stringify(body));
    assert.equal(result.body.code, "VALIDATION_ERROR");
  }
  assert.equal((await call("admin", "PATCH", "/admin/users/999999/status", { active: false })).status, 404);
  const { rows: [vanna] } = await db.query("SELECT is_active, role FROM users WHERE id = $1", [ids.vanna]);
  assert.deepEqual(vanna, { is_active: true, role: "customer" });
});

test("administrators review pending registrations; approved shops are listed and rejected ones are not", async () => {
  await call("owner2", "POST", "/shops/registrations", { name: "Leaky Pipes Co", category: "Plumbing", address: "Street 63" });

  const pending = await call("admin", "GET", "/admin/shop-registrations?status=pending");
  assert.equal(pending.status, 200);
  const byName = Object.fromEntries(pending.body.data.map((registration) => [registration.name, registration]));
  assert.deepEqual(Object.keys(byName).sort(), ["CoolTech AC Service", "Leaky Pipes Co"]);
  assert.equal(byName["Leaky Pipes Co"].owner.email, "owner2@example.com");
  assert.equal(byName["Leaky Pipes Co"].publiclyListed, false);

  const publicNames = async () => (await call(null, "GET", "/shops?limit=100")).body.data.map((shop) => shop.name);
  assert.deepEqual(await publicNames(), [], "pending shops are not public");

  const approved = await call("admin", "PATCH", `/admin/shop-registrations/${byName["CoolTech AC Service"].id}`, { status: "approved" });
  assert.equal(approved.status, 200);
  assert.equal(approved.body.data.publiclyListed, true);
  const rejected = await call("admin", "PATCH", `/admin/shop-registrations/${byName["Leaky Pipes Co"].id}`, {
    status: "rejected", reason: "  Business address could not be verified.  ",
  });
  assert.equal(rejected.status, 200);
  assert.equal(rejected.body.data.rejectionReason, "Business address could not be verified.");

  assert.deepEqual(await publicNames(), ["CoolTech AC Service"], "approved is visible, rejected is not");
  assert.equal((await call(null, "GET", `/shops/${byName["Leaky Pipes Co"].id}`)).status, 404);
  assert.equal((await call(null, "GET", `/shops/${byName["CoolTech AC Service"].id}`)).status, 200);

  const reviewed = await call("admin", "GET", "/admin/shop-registrations?status=rejected");
  assert.equal(reviewed.body.data[0].rejectionReason, "Business address could not be verified.");
  assert.deepEqual(reviewed.body.data[0].reviewedBy, { id: ids.admin, name: "Platform Admin" });
  assert.equal((await call("admin", "GET", "/admin/shop-registrations?status=pending")).body.data.length, 0);
  assert.equal((await call("admin", "PATCH", `/admin/shop-registrations/${byName["Leaky Pipes Co"].id}`, { status: "approved" })).status, 409);

  const { rows: [approvedRow] } = await db.query("SELECT rejection_reason, reviewed_by::text FROM shop_registrations WHERE name = 'CoolTech AC Service'");
  assert.deepEqual(approvedRow, { rejection_reason: null, reviewed_by: ids.admin });
});

test("a deactivated owner's shop is hidden from customers and cannot receive requests until reactivated", async () => {
  const loggedIn = await login("dara@example.com"); // the earlier deactivation ended Dara's old sessions
  cookies.dara = loggedIn.headers.get("set-cookie").split(";")[0];
  const { rows: [shop] } = await db.query("SELECT id::text FROM shop_registrations WHERE name = 'CoolTech AC Service'");
  const publicNames = async () => (await call(null, "GET", "/shops?limit=100")).body.data.map((item) => item.name);
  assert.deepEqual(await publicNames(), ["CoolTech AC Service"]);

  assert.equal((await call("admin", "PATCH", `/admin/users/${ids.owner}/status`, { active: false })).status, 200);
  const hidden = await call(null, "GET", "/shops?limit=100");
  assert.deepEqual(hidden.body.data, []);
  assert.equal(hidden.body.pagination.total, 0);
  assert.equal((await call(null, "GET", `/shops/${shop.id}`)).status, 404);
  const blockedRequest = await call("dara", "POST", "/repair-requests", repairRequestForm(shop.id));
  assert.equal(blockedRequest.status, 400, JSON.stringify(blockedRequest.body));
  const { rows: [requests] } = await db.query("SELECT COUNT(*)::int AS count FROM repair_requests");
  assert.equal(requests.count, 0, "no request was saved for the hidden shop");
  const registration = (await call("admin", "GET", "/admin/shop-registrations?status=approved")).body.data[0];
  assert.equal(registration.status, "approved", "the registration itself is unchanged");

  assert.equal((await call("admin", "PATCH", `/admin/users/${ids.owner}/status`, { active: true })).status, 200);
  assert.deepEqual(await publicNames(), ["CoolTech AC Service"], "visible again after reactivation");
  const accepted = await call("dara", "POST", "/repair-requests", repairRequestForm(shop.id));
  assert.equal(accepted.status, 201, JSON.stringify(accepted.body));
});

test("administrative actions are recorded in the activity log", async () => {
  const { body } = await call("admin", "GET", `/admin/activity-logs?actorId=${ids.admin}&limit=100`);
  const actions = body.data.map((entry) => `${entry.action}:${entry.entity.type}`);

  assert.deepEqual(actions.filter((action) => !action.startsWith("user.registered")), [
    "user.activated:user",
    "user.deactivated:user",
    "shop.registration_rejected:shop_registration",
    "shop.registration_approved:shop_registration",
    "user.activated:user",
    "user.deactivated:user",
  ]);
  const deactivation = body.data.find((entry) => entry.action === "user.deactivated" && entry.entity.id === ids.dara);
  assert.deepEqual(deactivation.actor, { id: ids.admin, role: "admin", name: "Platform Admin" });
  assert.deepEqual(deactivation.entity, { type: "user", id: ids.dara });
  assert.deepEqual(deactivation.details, {
    email: "dara@example.com", role: "customer", previousStatus: "active", status: "inactive",
    sessionsEnded: 2, reason: "Repeated fake bookings.",
  });
  const rejection = body.data.find((entry) => entry.action === "shop.registration_rejected");
  assert.equal(rejection.details.reason, "Business address could not be verified.");

  const filtered = await call("admin", "GET", "/admin/activity-logs?action=user.deactivated");
  assert.equal(filtered.status, 200);
  assert.equal(filtered.body.data.length, 2);
});
