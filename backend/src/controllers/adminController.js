import { listActivityLogs } from "../services/activityLogService.js";
import { changeUserStatus, getUserDetails, listUsers } from "../services/adminUserService.js";
import { decideShopRegistration, listShopRegistrations } from "../services/shopReviewService.js";

// HTTP layer for administrator-only endpoints. request.user is the verified
// admin (see routes/admin.js).
export function createAdminController(database) {
  return {
    async listActivityLogs(request, response) {
      response.set("Cache-Control", "private, no-store");
      response.json(await listActivityLogs(request.query, database));
    },

    async listShopRegistrations(request, response) {
      response.json(await listShopRegistrations(request.query, database));
    },

    async listUsers(request, response) {
      response.set("Cache-Control", "private, no-store");
      response.json(await listUsers(request.query, database));
    },

    async getUser(request, response) {
      response.set("Cache-Control", "private, no-store");
      response.json({ data: await getUserDetails(request.params.userId, database) });
    },

    async changeUserStatus(request, response) {
      const data = await changeUserStatus(request.params.userId, request.body, request.user, database);
      response.json({ message: data.isActive ? "Account activated." : "Account deactivated. The user has been logged out.", data });
    },

    async reviewShopRegistration(request, response) {
      const data = await decideShopRegistration(request.params.shopId, request.body, request.user, database);
      response.json({ message: `Shop registration ${data.status}.`, data });
    },
  };
}
