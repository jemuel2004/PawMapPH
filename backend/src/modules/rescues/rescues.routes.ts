import { Router } from "express";
import { allow, signedIn } from "@/middleware/auth";
import { rescuesController as c } from "./rescues.controller";

export const rescuesRoutes = Router();
const admin = allow("admin");
const rescuer = allow("rescuer");

rescuesRoutes.post("/rescues", signedIn, c.submit);
rescuesRoutes.post("/rescues/notes", signedIn, c.addNote);
rescuesRoutes.post("/rescues/:id/cancel", signedIn, c.cancel);
rescuesRoutes.post("/admin/rescues/review", admin, c.review);
rescuesRoutes.post("/admin/rescues/assign", admin, c.assign);
rescuesRoutes.post("/admin/rescues/status", admin, c.setStatus);
rescuesRoutes.post("/admin/rescues/:id/merge", admin, c.merge);
rescuesRoutes.post("/rescuer/cases/respond", rescuer, c.rescuerRespond);
rescuesRoutes.post("/rescuer/cases/resolve", rescuer, c.rescuerResolve);
rescuesRoutes.get("/admin/rescues", admin, c.adminList);
rescuesRoutes.get("/admin/rescues/:id", admin, c.adminCase);
