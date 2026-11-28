import { pool } from "../config/database.js";
import { findActivities } from "../models/activityLogModel.js";
import { countUsers, findUserDetails, findUsers, setUserActive } from "../models/adminUserModel.js";
import { AppError } from "../utils/AppError.js";
import { ACTIVITY, ENTITY, recordActivity, toActivityEntry } from "./activityLogService.js";
import { parsePagination } from "./shopService.js";

// Administrator user management: list, search, details, activate/deactivate.

export const USER_ROLES = ["customer", "owner", "shop_owner", "admin"];
const STATUSES = { active: true, inactive: false };
const MAX_SEARCH_LENGTH = 100;
const MAX_REASON_LENGTH = 500;
const RECENT_ACTIVITY_LIMIT = 10;

function toIso(value) {
  return value ? new Date(value).toISOString() : null;
}

export function toAdminUser(row) {
  return {
    id: String(row.id),
    name: row.name,
    email: row.email,
    phone: row.phone || null,
    role: row.role,
    status: row.is_active === false ? "inactive" : "active",
    isActive: row.is_active !== false,
    createdAt: toIso(row.created_at),
    updatedAt: toIso(row.updated_at),
    deactivatedAt: toIso(row.deactivated_at),
  };
}

function readOne(query, name, errors) {
  const value = query[name];
  if (value === undefined) return null;
  if (typeof value !== "string") {
    errors[name] = `Provide ${name} only once.`;
    return null;
  }
  return value.trim() || null;
}

export function parseUserFilters(query = {}) {
  const errors = {};
  const allowed = new Set(["page", "limit", "search", "role", "status"]);
  for (const key of Object.keys(query)) {
    if (!allowed.has(key)) errors[key] = "Unknown filter.";
  }
  const search = readOne(query, "search", errors);
  if (search && search.length > MAX_SEARCH_LENGTH) errors.search = `Search must be ${MAX_SEARCH_LENGTH} characters or fewer.`;
  const role = readOne(query, "role", errors);
  if (role && !USER_ROLES.includes(role)) errors.role = `Role must be one of: ${USER_ROLES.join(", ")}.`;
  const status = readOne(query, "status", errors);
  if (status && !(status in STATUSES)) errors.status = "Status must be active or inactive.";
  let pagination = null;
  try {
    pagination = parsePagination({ page: query.page, limit: query.limit });
  } catch (error) {
    if (!error.errors) throw error;
    Object.assign(errors, error.errors);
  }
  if (Object.keys(errors).length) throw AppError.badRequest("Validation failed.", errors);
  return { search, role, active: status ? STATUSES[status] : null, status, ...pagination };
}

export async function listUsers(query, database = pool) {
  const { search, role, active, status, page, limit, offset } = parseUserFilters(query);
  const filters = { search, role, active };
  const total = await countUsers(filters, database);
  const rows = total > offset ? await findUsers(filters, { limit, offset }, database) : [];
  return {
    data: rows.map(toAdminUser),
    filters: { search, role, status },
    pagination: { page, limit, total, totalPages: Math.ceil(total / limit) },
  };
}

function parseUserId(userId) {
  if (typeof userId !== "string" || !/^[1-9]\d{0,17}$/.test(userId)) throw AppError.notFound("User not found.");
  return userId;
}

export async function getUserDetails(userId, database = pool) {
  const row = await findUserDetails(parseUserId(userId), database);
  if (!row) throw AppError.notFound("User not found.");
  const recent = await findActivities({ actorId: String(row.id) }, { limit: RECENT_ACTIVITY_LIMIT, offset: 0 }, database);
  return {
    ...toAdminUser(row),
    activeSessions: Number(row.active_session_count ?? 0),
    repairRequestCount: Number(row.repair_request_count ?? 0),
    shopRegistration: row.shop_id == null ? null : {
      id: String(row.shop_id),
      name: row.shop_name,
      category: row.shop_category,
      status: row.shop_status,
      rejectionReason: row.shop_rejection_reason || null,
    },
    recentActivity: recent.map(toActivityEntry),
  };
}

// PATCH body: { "active": false, "reason": "optional, up to 500 characters" }
export async function changeUserStatus(userId, body, admin, database = pool) {
  const id = parseUserId(userId);
  const errors = {};
  for (const key of Object.keys(body || {})) {
    if (key !== "active" && key !== "reason") errors[key] = "This field cannot be changed here.";
  }
  if (typeof body?.active !== "boolean") errors.active = "Active must be true or false.";
  if (body?.reason !== undefined && typeof body.reason !== "string") errors.reason = "Reason must be text.";
  const reason = typeof body?.reason === "string" ? body.reason.trim() : "";
  if (reason.length > MAX_REASON_LENGTH) errors.reason = `Reason must be ${MAX_REASON_LENGTH} characters or fewer.`;
  if (Object.keys(errors).length) throw AppError.badRequest("Validation failed.", errors);
  // An administrator cannot lock themselves out (this also means the last
  // active administrator can never be deactivated).
  if (id === String(admin.id) && body.active === false) {
    throw AppError.conflict("You cannot deactivate your own account.");
  }

  const result = await setUserActive(id, body.active, database);
  if (!result) throw AppError.notFound("User not found.");
  if (result.unchanged) {
    throw AppError.conflict(`This account is already ${body.active ? "active" : "deactivated"}.`);
  }

  await recordActivity(database, {
    actor: admin,
    action: body.active ? ACTIVITY.USER_ACTIVATED : ACTIVITY.USER_DEACTIVATED,
    entityType: ENTITY.USER,
    entityId: id,
    details: {
      email: result.user.email,
      role: result.user.role,
      previousStatus: body.active ? "inactive" : "active",
      status: body.active ? "active" : "inactive",
      ...(body.active ? {} : { sessionsEnded: result.sessionsEnded }),
      ...(reason ? { reason } : {}),
    },
  });
  return { ...toAdminUser(result.user), sessionsEnded: result.sessionsEnded };
}
