import { Router } from "express";
import { allow, signedIn } from "@/middleware/auth";
import { notificationsController as c } from "./notifications.controller";

export const notificationsRoutes = Router();
const admin = allow("admin");

notificationsRoutes.get("/announcements/active", c.active);
notificationsRoutes.get("/notifications/inbox", c.inbox);
notificationsRoutes.get("/notifications", c.list);
notificationsRoutes.post("/notifications", c.markRead);
notificationsRoutes.get("/notifications/stream", c.stream);
notificationsRoutes.post("/announcements/:id/dismiss", signedIn, c.dismissAnnouncement);
notificationsRoutes.post("/admin/announcements", admin, c.saveAnnouncement);
notificationsRoutes.delete("/admin/announcements/:id", admin, c.deleteAnnouncement);
notificationsRoutes.post("/admin/notification-events", admin, c.updateEvent);
notificationsRoutes.post("/admin/notification-events/:key/toggle", admin, c.toggleEvent);
notificationsRoutes.post("/admin/notification-events/:key/test", admin, c.testEvent);
notificationsRoutes.get("/admin/notifications", allow("admin"), c.adminOverview);
