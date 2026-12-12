import type { Role } from "@pawmap/shared/constants";
import { getCurrentUser, requireRole, requireUser } from "@/lib/auth";
import { parseQuery, query, queryRecord } from "@/utils/handlers";
import * as service from "./dashboard.service";
import { shellQuery } from "./dashboard.validation";

const AREA_ROLES: Record<"admin" | "rescuer" | "shelter", Role[]> = { admin: ["admin", "staff"], rescuer: ["rescuer"], shelter: ["shelter_manager"] };

export const dashboardController = {
  /** GET /app/shell?area= — what the page frame needs: unread count and menu badges. */
  shell: query(async (req) => {
    const { area } = parseQuery(shellQuery, req, "Unknown area");
    const user = await getCurrentUser();
    if (!user) return { unread: 0, counts: {} };
    if (area === "site") return { unread: await service.unreadCount(user.id), counts: {} };
    await requireRole(...AREA_ROLES[area]);
    const [unread, counts] = await Promise.all([service.unreadCount(user.id), service.navCounts(area, user)]);
    return { unread, counts };
  }),
  adminDashboard: query(async () => service.adminDashboard(await requireUser())),
  verificationQueue: query(async (req) => service.verificationQueue(queryRecord(req), await requireUser())),
};
