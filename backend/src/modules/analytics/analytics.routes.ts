import { Router } from "express";
import { analyticsController as c } from "./analytics.controller";
import { allow } from "@/middleware/auth";

export const analyticsRoutes = Router();
analyticsRoutes.get("/admin/analytics", allow("admin"), c.overview);
