import { Router } from "express";
import { dashboardController as c } from "./dashboard.controller";
import { allow } from "@/middleware/auth";

export const dashboardRoutes = Router();

dashboardRoutes.get("/app/shell", c.shell);
dashboardRoutes.get("/admin/dashboard", allow("admin"), c.adminDashboard);
dashboardRoutes.get("/admin/verification", allow("admin"), c.verificationQueue);
