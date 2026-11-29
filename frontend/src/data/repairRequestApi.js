async function readResponse(response) {
  const result = await response.json().catch(() => null);
  if (!response.ok) throw new Error(result?.message || "Could not load repair requests. Please try again.");
  if (!result || typeof result !== "object") {
    throw new Error("The server returned an invalid response. Please try again.");
  }
  return result;
}

export function displayRepairRequest(request) {
  return {
    ...request,
    shop: request.shop?.name || "Repair shop",
    appliance: request.category,
    issue: request.problemDescription,
    brandModel: request.applianceDetails,
    customerName: request.contactName || request.customer?.name,
    customerPhone: request.contactPhone || request.customer?.phone,
    phone: request.contactPhone,
    date: request.appointmentDate || "Timing to be confirmed",
    time: request.appointmentTime || "Shop to confirm arrival",
    preferredDate: request.appointmentDate,
    preferredTime: request.appointmentTime,
    photoAttachments: request.photos || [],
    updatedAt: request.statusHistory?.at(-1)?.createdAt || request.createdAt,
  };
}

export async function loadRepairRequests() {
  const requests = [];
  let page = 1;
  let totalPages;
  do {
    const result = await fetch(`/api/repair-requests?page=${page}&limit=100`, { credentials: "include" }).then(readResponse);
    requests.push(...result.requests.map(displayRepairRequest));
    totalPages = result.pagination.totalPages;
    page++;
  } while (page <= totalPages);
  return requests;
}

export class RepairRequestError extends Error {
  constructor(status, message) {
    super(message);
    this.status = status;
  }
}

// GET /api/repair-requests/:id: available to the customer who made the request
// and to the owner of the shop it was sent to.
export async function fetchRepairRequest(id, signal) {
  const response = await fetch(`/api/repair-requests/${encodeURIComponent(id)}`, { credentials: "include", signal });
  const result = await response.json().catch(() => ({}));
  if (!response.ok) {
    throw new RepairRequestError(response.status, result.message || "Could not load this repair request. Please try again.");
  }
  return displayRepairRequest(result.request);
}

// Changes the customer's preferred date, time and scheduling notes. The server
// accepts this only while the request is Pending; it never confirms a booking.
export async function updateAppointmentPreferences(id, preferences) {
  return fetch(`/api/repair-requests/${encodeURIComponent(id)}/appointment-preferences`, {
    method: "PATCH",
    credentials: "include",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify(preferences),
  }).then(readResponse);
}

export async function updateRepairStatus(id, status, rejectionReason = "", cancellation = {}) {
  const result = await fetch(`/api/repair-requests/${encodeURIComponent(id)}/status`, {
    method: "PATCH",
    credentials: "include",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({ ...cancellation, status: status === "In progress" ? "In Progress" : status, rejectionReason }),
  }).then(readResponse);
  return result.request;
}
