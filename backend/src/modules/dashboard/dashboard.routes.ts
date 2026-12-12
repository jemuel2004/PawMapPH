import { Router } from "express";
import { VERIFICATION_PERMISSIONS } from "@pawmap/shared/permissions";
import { allow, permit } from "@/middleware/auth";
import { dashboardController as c } from "./dashboard.controller";

export const dashboardRoutes = Router();

dashboardRoutes.get("/app/shell", c.shell);
// Both show only what the person's role includes.
dashboardRoutes.get("/admin/dashboard", allow("admin", "staff"), c.adminDashboard);
dashboardRoutes.get("/admin/verification", permit(...VERIFICATION_PERMISSIONS), c.verificationQueue);
