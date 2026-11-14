import { Router } from "express";
import { allow } from "@/middleware/auth";
import { duplicatesController as c } from "./duplicates.controller";

export const duplicatesRoutes = Router();

duplicatesRoutes.post("/admin/duplicates/resolve", allow("admin"), c.resolve);
duplicatesRoutes.get("/admin/duplicates", allow("admin"), c.adminList);
