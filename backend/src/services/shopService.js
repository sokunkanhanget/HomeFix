import { pool } from "../config/database.js";
import {
  countApprovedShops, countEmergencyShops, findApprovedShopById, findApprovedShops, findEmergencyShops,
} from "../models/shopModel.js";
import { AppError } from "../utils/AppError.js";

// Public repair shop data: listing (validation, pagination) and single-shop
// details. Only business details are returned; the owner's ID, name, email and
// phone are never part of a public response.

export const DEFAULT_PAGE_SIZE = 12;
export const MAX_PAGE_SIZE = 100;

// Shop IDs are positive whole numbers that fit in PostgreSQL BIGINT.
const SHOP_ID_PATTERN = /^[1-9]\d{0,17}$/;

function readPositiveInteger(query, name, fallback, errors) {
  const raw = query[name];
  if (raw === undefined) return fallback;
  if (typeof raw !== "string") {
    errors[name] = `Provide ${name} only once.`;
    return fallback;
  }
  if (!/^[1-9]\d*$/.test(raw) || !Number.isSafeInteger(Number(raw))) {
    errors[name] = `${name[0].toUpperCase()}${name.slice(1)} must be a whole number of 1 or more.`;
    return fallback;
  }
  return Number(raw);
}

export function parsePagination(query = {}) {
  const errors = {};
  const page = readPositiveInteger(query, "page", 1, errors);
  const limit = readPositiveInteger(query, "limit", DEFAULT_PAGE_SIZE, errors);
  if (!errors.limit && limit > MAX_PAGE_SIZE) errors.limit = `Limit must be ${MAX_PAGE_SIZE} or less.`;
  if (!errors.page && !errors.limit && !Number.isSafeInteger((page - 1) * limit)) {
    errors.page = "Page is too large.";
  }
  if (Object.keys(errors).length) throw AppError.badRequest("Validation failed.", errors);
  return { page, limit, offset: (page - 1) * limit };
}

// Fallback slug for a category that is not in the service_categories catalog.
function slugify(name) {
  return name.toLowerCase().replace(/[^a-z0-9]+/g, "-").replace(/^-+|-+$/g, "");
}

function toIso(value) {
  return value ? new Date(value).toISOString() : null;
}

export function toPublicShop(row) {
  const category = row.category?.trim() || null;
  return {
    id: String(row.id),
    name: row.name,
    description: row.description || "",
    location: row.address,
    address: row.address,
    phone: row.phone || null,
    email: row.email || null,
    operatingHours: row.operating_hours || null,
    serviceType: row.service_type || null,
    supportsEmergency: row.supports_emergency === true,
    // Main category, kept for pages that filter shops by a single category.
    category,
    categories: category ? [{ slug: row.category_slug || slugify(category), name: category }] : [],
  };
}

export const MAX_FILTER_LENGTH = 120;
export const MAX_LOCATION_TERMS = 8;
export const NO_EMERGENCY_SHOPS_MESSAGE =
  "No approved repair shops offering emergency services match your search. Try a different location or category, or submit a regular repair request.";

function readText(query, name, errors) {
  const raw = query[name];
  if (raw === undefined) return "";
  if (typeof raw !== "string") {
    errors[name] = `Provide ${name} only once.`;
    return "";
  }
  const value = raw.trim().replace(/\s+/g, " ");
  if (value.length > MAX_FILTER_LENGTH) {
    errors[name] = `${name[0].toUpperCase()}${name.slice(1)} must be ${MAX_FILTER_LENGTH} characters or fewer.`;
  }
  return value;
}

// ?location=Toul Kork&category=air-conditioner. Both are optional; empty values
// mean "no filter". Location words are matched separately, so "Toul Kork
// Phnom Penh" finds "Street 516, Toul Kork, Phnom Penh".
export function parseEmergencyFilters(query = {}) {
  const errors = {};
  const location = readText(query, "location", errors);
  const category = readText(query, "category", errors);
  const locationTerms = location.split(/[\s,]+/).filter(Boolean);
  if (!errors.location && locationTerms.length > MAX_LOCATION_TERMS) {
    errors.location = `Use ${MAX_LOCATION_TERMS} words or fewer for the location.`;
  }
  let pagination = null;
  try {
    pagination = parsePagination(query);
  } catch (error) {
    Object.assign(errors, error.errors);
  }
  if (Object.keys(errors).length) throw AppError.badRequest("Validation failed.", errors);
  return { location: location || null, locationTerms, category: category || null, ...pagination };
}

export async function listEmergencyShops(query, database = pool) {
  const { location, locationTerms, category, page, limit, offset } = parseEmergencyFilters(query);
  const filters = { locationTerms, category };
  const total = await countEmergencyShops(filters, database);
  const rows = total > offset ? await findEmergencyShops(filters, { limit, offset }, database) : [];
  return {
    data: rows.map(toPublicShop),
    filters: { location, category },
    pagination: { page, limit, total, totalPages: Math.ceil(total / limit) },
    ...(total === 0 ? { message: NO_EMERGENCY_SHOPS_MESSAGE } : {}),
  };
}

export async function listApprovedShops(query, database = pool) {
  const { page, limit, offset } = parsePagination(query);
  const total = await countApprovedShops(database);
  const rows = total > offset ? await findApprovedShops({ limit, offset }, database) : [];
  return {
    data: rows.map(toPublicShop),
    pagination: { page, limit, total, totalPages: Math.ceil(total / limit) },
  };
}

const shopNotFound = () => AppError.notFound("Repair shop not found.");

// Details of one approved shop: the listing fields plus details for
// evaluating the shop.
export async function getPublicShopDetails(shopId, database = pool) {
  // Any ID that cannot exist is answered exactly like a missing shop, so the
  // response never reveals whether a pending or rejected shop exists.
  if (typeof shopId !== "string" || !SHOP_ID_PATTERN.test(shopId)) throw shopNotFound();
  const row = await findApprovedShopById(shopId, database);
  if (!row) throw shopNotFound();
  return {
    ...toPublicShop(row),
    verified: true,
    listedSince: toIso(row.reviewed_at || row.submitted_at),
  };
}
