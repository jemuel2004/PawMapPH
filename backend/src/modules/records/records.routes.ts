import { Router } from "express";
import { permit } from "@/middleware/auth";
import { recordsController as c } from "./records.controller";

export const recordsRoutes = Router();

// Map popups and cluster lists (public; sensitive locations stay generalized)
recordsRoutes.get("/records/at", c.at);
recordsRoutes.get("/records/:id", c.popup);
recordsRoutes.get("/records/:id/position", permit("records.edit"), c.position);

recordsRoutes.get("/admin/records", permit("records.view"), c.adminList);
recordsRoutes.get("/admin/records/:id", permit("records.view"), c.adminRecord);
recordsRoutes.post("/admin/records", permit("records.create"), c.create);
recordsRoutes.put("/admin/records", permit("records.edit"), c.update);
recordsRoutes.post("/admin/records/verification", permit("records.approve"), c.setVerification);
recordsRoutes.post("/admin/records/:id/move", permit("records.edit"), c.move);
recordsRoutes.delete("/admin/records/:id", permit("records.delete"), c.remove);
