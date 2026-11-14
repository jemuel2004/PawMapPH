import { Router } from "express";
import { allow } from "@/middleware/auth";
import { recordsController as c } from "./records.controller";

export const recordsRoutes = Router();
const admin = allow("admin");

// Map popups and cluster lists (public; sensitive locations stay generalized)
recordsRoutes.get("/records/at", c.at);
recordsRoutes.get("/records/:id", c.popup);
recordsRoutes.get("/records/:id/position", admin, c.position);

recordsRoutes.post("/admin/records", admin, c.create);
recordsRoutes.put("/admin/records", admin, c.update);
recordsRoutes.post("/admin/records/verification", admin, c.setVerification);
recordsRoutes.post("/admin/records/:id/move", admin, c.move);
recordsRoutes.delete("/admin/records/:id", admin, c.remove);
recordsRoutes.get("/admin/records/:id", allow("admin"), c.adminRecord);
recordsRoutes.get("/admin/records", allow("admin"), c.adminList);
