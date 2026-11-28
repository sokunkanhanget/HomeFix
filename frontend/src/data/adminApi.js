// Administrator APIs (/api/admin/*). Every call sends the session cookie; the
// server checks that the user is an administrator.

export class AdminApiError extends Error {
  constructor(status, message) {
    super(message);
    this.status = status;
  }
}

async function request(path, { method = "GET", body, signal } = {}) {
  const response = await fetch(`/api/admin${path}`, {
    method,
    credentials: "include",
    signal,
    headers: body === undefined ? undefined : { "Content-Type": "application/json" },
    body: body === undefined ? undefined : JSON.stringify(body),
  });
  const result = await response.json().catch(() => ({}));
  if (!response.ok) {
    const fieldError = result.errors && Object.values(result.errors)[0];
    throw new AdminApiError(response.status, fieldError || result.message || "Something went wrong. Please try again.");
  }
  return result;
}

function query(params) {
  const search = new URLSearchParams();
  for (const [key, value] of Object.entries(params)) {
    if (value !== undefined && value !== null && value !== "") search.set(key, String(value));
  }
  return search.toString();
}

// Users
export const fetchUsers = ({ page = 1, limit = 20, search = "", role = "", status = "" } = {}, signal) =>
  request(`/users?${query({ page, limit, search, role, status })}`, { signal });
export const fetchUser = (id, signal) => request(`/users/${encodeURIComponent(id)}`, { signal }).then((result) => result.data);
export const setUserActive = (id, active, reason = "") =>
  request(`/users/${encodeURIComponent(id)}/status`, { method: "PATCH", body: { active, ...(reason.trim() ? { reason: reason.trim() } : {}) } });

// Shop registrations
export const fetchShopRegistrations = ({ status = "", page = 1, limit = 100 } = {}, signal) =>
  request(`/shop-registrations?${query({ status, page, limit })}`, { signal });
export const reviewShopRegistration = (id, status, reason = "") =>
  request(`/shop-registrations/${encodeURIComponent(id)}`, { method: "PATCH", body: { status, ...(reason.trim() ? { reason: reason.trim() } : {}) } });
