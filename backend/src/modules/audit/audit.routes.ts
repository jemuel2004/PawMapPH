import { Router } from "express";
import { auditController as c } from "./audit.controller";
import { allow } from "@/middleware/auth";

export const auditRoutes = Router();
auditRoutes.get("/admin/audit", allow("admin"), c.adminList);
