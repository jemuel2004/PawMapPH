import { Router } from "express";
import { allow, permit } from "@/middleware/auth";
import { settingsController as c } from "./settings.controller";

export const settingsRoutes = Router();
const admin = allow("admin");
const view = permit("settings.view");
const manage = permit("settings.manage");

settingsRoutes.get("/settings/public", c.publicSettings);

settingsRoutes.get("/admin/settings", view, c.adminGeneral);
settingsRoutes.put("/admin/settings", manage, c.saveSystem);
settingsRoutes.post("/admin/settings/logo", manage, c.uploadLogo);
settingsRoutes.delete("/admin/settings/logo", manage, c.removeLogo);
settingsRoutes.get("/admin/categories", view, c.adminCategories);
settingsRoutes.post("/admin/categories", manage, c.saveCategory);
settingsRoutes.delete("/admin/categories/:id", manage, c.deleteCategory);
settingsRoutes.get("/admin/geography", view, c.geography);
settingsRoutes.post("/admin/geography/reassign", manage, c.reassignAreas);

// How everyone signs in is decided by administrators only.
settingsRoutes.get("/admin/settings/security", admin, c.adminSecurity);
settingsRoutes.put("/admin/settings/security", admin, c.saveSecurity);
settingsRoutes.post("/admin/settings/security/test-email", admin, c.sendTestEmail);
settingsRoutes.get("/admin/settings/mail", admin, c.adminMail);
settingsRoutes.put("/admin/settings/mail", admin, c.saveMail);
settingsRoutes.delete("/admin/settings/mail", admin, c.removeMail);
settingsRoutes.post("/admin/settings/mail/test", admin, c.sendTestEmail);

settingsRoutes.get("/admin/backups", permit("backups.view"), c.adminBackups);
settingsRoutes.post("/admin/backups", permit("backups.create"), c.createBackup);
settingsRoutes.post("/admin/backups/:id/verify", permit("backups.create"), c.verifyBackup);
settingsRoutes.delete("/admin/backups/:id", permit("backups.delete"), c.deleteBackup);
settingsRoutes.put("/admin/settings/backups", permit("backups.manage"), c.saveBackupSchedule);
settingsRoutes.get("/backups/:id", admin, c.downloadBackup);
