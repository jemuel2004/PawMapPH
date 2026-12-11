import { Router } from "express";
import { allow } from "@/middleware/auth";
import { settingsController as c } from "./settings.controller";

export const settingsRoutes = Router();
const admin = allow("admin");

settingsRoutes.get("/settings/public", c.publicSettings);
settingsRoutes.put("/admin/settings", admin, c.saveSystem);
settingsRoutes.put("/admin/settings/backups", admin, c.saveBackupSchedule);
settingsRoutes.get("/admin/settings/security", admin, c.adminSecurity);
settingsRoutes.put("/admin/settings/security", admin, c.saveSecurity);
settingsRoutes.post("/admin/settings/security/test-email", admin, c.sendTestEmail);
settingsRoutes.post("/admin/settings/logo", admin, c.uploadLogo);
settingsRoutes.delete("/admin/settings/logo", admin, c.removeLogo);
settingsRoutes.post("/admin/categories", admin, c.saveCategory);
settingsRoutes.delete("/admin/categories/:id", admin, c.deleteCategory);
settingsRoutes.post("/admin/geography/reassign", admin, c.reassignAreas);
settingsRoutes.post("/admin/backups", admin, c.createBackup);
settingsRoutes.get("/backups/:id", admin, c.downloadBackup);
settingsRoutes.post("/admin/backups/:id/verify", admin, c.verifyBackup);
settingsRoutes.delete("/admin/backups/:id", admin, c.deleteBackup);
settingsRoutes.get("/admin/settings", allow("admin"), c.adminGeneral);
settingsRoutes.get("/admin/categories", allow("admin"), c.adminCategories);
settingsRoutes.get("/admin/backups", allow("admin"), c.adminBackups);
settingsRoutes.get("/admin/geography", admin, c.geography);
