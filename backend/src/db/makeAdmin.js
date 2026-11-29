// Gives an existing account the administrator role.
//
//   npm run make-admin -- you@example.com
//
// Uses DATABASE_URL (from the environment or backend/.env). For a hosted
// database, set it to the database's *external* connection string first.
// The user must log out and log in again to get an administrator session.
import { env } from "../config/env.js";

const email = (process.argv[2] || "").trim().toLowerCase();

async function main() {
  if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email)) {
    console.error("Usage: npm run make-admin -- you@example.com");
    return 1;
  }
  if (!env.databaseUrl) {
    console.error("DATABASE_URL is not set. Set it to the database connection string first.");
    return 1;
  }
  const { pool } = await import("../config/database.js");
  try {
    const result = await pool.query(
      "UPDATE users SET role = 'admin', updated_at = NOW() WHERE LOWER(BTRIM(email)) = $1 RETURNING id, name, email",
      [email],
    );
    if (!result.rows.length) {
      console.error(`No account uses ${email}. Register it on the website first, then run this again.`);
      return 1;
    }
    const user = result.rows[0];
    console.log(`${user.name} (${user.email}) is now an administrator. Log out and log in again to use the admin pages.`);
    return 0;
  } catch (error) {
    console.error(`Could not update the account: ${error.message}`);
    return 1;
  } finally {
    await pool.end();
  }
}

process.exitCode = await main();
