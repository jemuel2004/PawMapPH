import { Router } from "express";
import { permit, signedIn } from "@/middleware/auth";
import { notificationsController as c } from "./notifications.controller";

export const notificationsRoutes = Router();
const manage = permit("notifications.manage");

notificationsRoutes.get("/announcements/active", c.active);
notificationsRoutes.get("/notifications/inbox", c.inbox);
notificationsRoutes.get("/notifications", c.list);
notificationsRoutes.post("/notifications", c.markRead);
notificationsRoutes.get("/notifications/stream", c.stream);
notificationsRoutes.post("/announcements/:id/dismiss", signedIn, c.dismissAnnouncement);

notificationsRoutes.get("/admin/notifications", permit("notifications.view"), c.adminOverview);
notificationsRoutes.post("/admin/announcements", permit("notifications.create"), c.saveAnnouncement);
notificationsRoutes.delete("/admin/announcements/:id", permit("notifications.delete"), c.deleteAnnouncement);
notificationsRoutes.post("/admin/notification-events", manage, c.updateEvent);
notificationsRoutes.post("/admin/notification-events/:key/toggle", manage, c.toggleEvent);
notificationsRoutes.post("/admin/notification-events/:key/test", manage, c.testEvent);
