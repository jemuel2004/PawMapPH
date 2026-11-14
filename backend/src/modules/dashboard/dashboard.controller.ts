import { getCurrentUser, requireRole } from "@/lib/auth";
import { parseQuery, query, queryRecord } from "@/utils/handlers";
import * as service from "./dashboard.service";
import { shellQuery } from "./dashboard.validation";

export const dashboardController = {
  /** GET /app/shell?area= — what the page frame needs: unread count and sidebar badges. */
  shell: query(async (req) => {
    const { area } = parseQuery(shellQuery, req, "Unknown area");
    const user = await getCurrentUser();
    if (!user) return { unread: 0, counts: {} };
    if (area === "site") return { unread: await service.unreadCount(user.id), counts: {} };
    await requireRole(area === "admin" ? "admin" : area === "rescuer" ? "rescuer" : "shelter_manager");
    const [unread, counts] = await Promise.all([service.unreadCount(user.id), service.navCounts(area, user)]);
    return { unread, counts };
  }),
  adminDashboard: query(async () => service.adminDashboard()),
  verificationQueue: query((req) => service.verificationQueue(queryRecord(req))),
};
