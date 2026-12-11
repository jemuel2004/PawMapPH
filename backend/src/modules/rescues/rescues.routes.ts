import { Router } from "express";
import { permit, signedIn } from "@/middleware/auth";
import { rescuesController as c } from "./rescues.controller";

export const rescuesRoutes = Router();

rescuesRoutes.post("/rescues", permit("reporting.create"), c.submit);
rescuesRoutes.post("/rescues/notes", signedIn, c.addNote);
rescuesRoutes.post("/rescues/:id/cancel", signedIn, c.cancel);
rescuesRoutes.get("/admin/rescues", permit("rescues.view"), c.adminList);
rescuesRoutes.get("/admin/rescues/:id", permit("rescues.view"), c.adminCase);
rescuesRoutes.post("/admin/rescues/review", permit("rescues.approve"), c.review);
rescuesRoutes.post("/admin/rescues/assign", permit("rescues.approve"), c.assign);
rescuesRoutes.post("/admin/rescues/:id/merge", permit("rescues.approve"), c.merge);
rescuesRoutes.post("/admin/rescues/status", permit("rescues.edit"), c.setStatus);
rescuesRoutes.post("/rescuer/cases/respond", permit("cases.edit"), c.rescuerRespond);
rescuesRoutes.post("/rescuer/cases/resolve", permit("cases.edit"), c.rescuerResolve);
