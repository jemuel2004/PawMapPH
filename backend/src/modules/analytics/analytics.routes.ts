import { Router } from "express";
import { analyticsController as c } from "./analytics.controller";
import { permit } from "@/middleware/auth";

export const analyticsRoutes = Router();
analyticsRoutes.get("/admin/analytics", permit("analytics.view"), c.overview);
