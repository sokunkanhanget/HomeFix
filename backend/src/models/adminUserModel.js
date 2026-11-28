import { pool } from "../config/database.js";

// Administrator access to user accounts. These functions return contact
// details, so they must only be used behind an admin check (routes/admin.js).
// password_hash is never selected.

const USER_COLUMNS = `users.id, users.name, users.email, users.phone, users.role,
  users.is_active, users.deactivated_at, users.created_at, users.updated_at`;

function escapeLike(term) {
  return term.replace(/[\\%_]/g, (character) => `\\${character}`);
}

// search: matches name, email or phone (case-insensitive). role / active: exact.
function userFilter({ search = null, role = null, active = null }) {
  const values = [search ? `%${escapeLike(search)}%` : null, role, active];
  const where = `
    ($1::text IS NULL OR users.name ILIKE $1 OR users.email ILIKE $1 OR COALESCE(users.phone, '') ILIKE $1)
    AND ($2::text IS NULL OR users.role = $2)
    AND ($3::boolean IS NULL OR users.is_active = $3)`;
  return { where, values };
}

export async function countUsers(filters, database = pool) {
  const { where, values } = userFilter(filters);
  const result = await database.query(`SELECT COUNT(*)::int AS total FROM users WHERE ${where}`, values);
  return Number(result.rows[0]?.total ?? 0);
}

// Newest accounts first; the id tie-breaker keeps page boundaries stable.
export async function findUsers(filters, { limit, offset }, database = pool) {
  const { where, values } = userFilter(filters);
  const result = await database.query(
    `SELECT ${USER_COLUMNS}
     FROM users
     WHERE ${where}
     ORDER BY users.created_at DESC, users.id DESC
     LIMIT $4 OFFSET $5`,
    [...values, limit, offset],
  );
  return result.rows;
}

export async function findUserDetails(userId, database = pool) {
  const result = await database.query(
    `SELECT ${USER_COLUMNS},
            (SELECT COUNT(*)::int FROM repair_requests WHERE repair_requests.customer_id = users.id) AS repair_request_count,
            (SELECT COUNT(*)::int FROM user_sessions
               WHERE user_sessions.user_id = users.id AND user_sessions.expires_at > NOW()) AS active_session_count,
            shop_registrations.id AS shop_id, shop_registrations.name AS shop_name,
            shop_registrations.status AS shop_status, shop_registrations.category AS shop_category,
            shop_registrations.rejection_reason AS shop_rejection_reason
     FROM users
     LEFT JOIN shop_registrations ON shop_registrations.owner_id = users.id
     WHERE users.id = $1`,
    [userId],
  );
  return result.rows[0] || null;
}

// Activates or deactivates an account in one transaction. The user row is
// locked first, so a login that is creating a session at the same moment
// either finishes before (and its session is deleted here) or sees the
// account as inactive (see createSession in routes/auth.js).
// Returns null when the user does not exist, { unchanged: row } when the
// account already has that status, or { user, sessionsEnded }.
export async function setUserActive(userId, active, database = pool) {
  const client = await database.connect();
  try {
    await client.query("BEGIN");
    const current = await client.query(
      `SELECT ${USER_COLUMNS} FROM users WHERE users.id = $1 FOR UPDATE`,
      [userId],
    );
    const user = current.rows[0];
    if (!user) {
      await client.query("ROLLBACK");
      return null;
    }
    if (user.is_active === active) {
      await client.query("ROLLBACK");
      return { unchanged: user };
    }
    const updated = await client.query(
      `UPDATE users
       SET is_active = $2,
           deactivated_at = CASE WHEN $2 THEN NULL ELSE NOW() END,
           updated_at = NOW()
       WHERE users.id = $1
       RETURNING ${USER_COLUMNS}`,
      [userId, active],
    );
    let sessionsEnded = 0;
    if (!active) {
      const deleted = await client.query("DELETE FROM user_sessions WHERE user_id = $1 RETURNING token_hash", [userId]);
      sessionsEnded = deleted.rows.length;
    }
    await client.query("COMMIT");
    return { user: updated.rows[0], sessionsEnded };
  } catch (error) {
    await client.query("ROLLBACK").catch(() => {});
    throw error;
  } finally {
    client.release();
  }
}
