import { Router } from "express";
import { accountRoutes } from "./account/account.routes";
import { adoptionRoutes } from "./adoption/adoption.routes";
import { authRoutes } from "./auth/auth.routes";
import { dashboardRoutes } from "./dashboard/dashboard.routes";
import { datasetsRoutes } from "./datasets/datasets.routes";
import { directoryRoutes } from "./directory/directory.routes";
import { duplicatesRoutes } from "./duplicates/duplicates.routes";
import { exportsRoutes } from "./exports/exports.routes";
import { feedbackRoutes } from "./feedback/feedback.routes";
import { filesRoutes } from "./files/files.routes";
import { geoRoutes } from "./geo/geo.routes";
import { lostfoundRoutes } from "./lostfound/lostfound.routes";
import { mailRoutes } from "./mail/mail.routes";
import { mapRoutes } from "./map/map.routes";
import { notificationsRoutes } from "./notifications/notifications.routes";
import { publicRoutes } from "./public/public.routes";
import { recordsRoutes } from "./records/records.routes";
import { rescuerRoutes } from "./rescuer/rescuer.routes";
import { rescuesRoutes } from "./rescues/rescues.routes";
import { rolesRoutes } from "./roles/roles.routes";
import { settingsRoutes } from "./settings/settings.routes";
import { lookupsRoutes } from "./lookups/lookups.routes";
import { auditRoutes } from "./audit/audit.routes";
import { analyticsRoutes } from "./analytics/analytics.routes";
import { routingRoutes } from "./routing/routing.routes";
import { searchRoutes } from "./search/search.routes";
import { shelterRoutes } from "./shelter/shelter.routes";
import { speciesRoutes } from "./species/species.routes";
import { usersRoutes } from "./users/users.routes";

/** Every module's routes, mounted under /api by app.ts. */
export const apiRouter = Router();

for (const routes of [
  authRoutes,
  dashboardRoutes,
  publicRoutes,
  accountRoutes,
  geoRoutes,
  mapRoutes,
  filesRoutes,
  exportsRoutes,
  notificationsRoutes,
  rescuesRoutes,
  rescuerRoutes,
  lostfoundRoutes,
  adoptionRoutes,
  shelterRoutes,
  directoryRoutes,
  recordsRoutes,
  speciesRoutes,
  datasetsRoutes,
  duplicatesRoutes,
  feedbackRoutes,
  usersRoutes,
  rolesRoutes,
  settingsRoutes,
  mailRoutes,
  lookupsRoutes,
  auditRoutes,
  analyticsRoutes,
  routingRoutes,
  searchRoutes,
]) {
  apiRouter.use(routes);
}
