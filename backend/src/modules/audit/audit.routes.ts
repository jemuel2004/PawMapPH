import { Router } from "express";
import { auditController as c } from "./audit.controller";
import { permit } from "@/middleware/auth";

export const auditRoutes = Router();
auditRoutes.get("/admin/audit", permit("audit.view"), c.adminList);
