import { Router } from "express";
import { allow, permit } from "@/middleware/auth";
import { rescuerController as c } from "./rescuer.controller";

export const rescuerRoutes = Router();
const rescuer = allow("rescuer");

// Their own profile and availability belong to every rescuer.
rescuerRoutes.get("/rescuer/dashboard", rescuer, c.dashboard);
rescuerRoutes.get("/rescuer/profile", rescuer, c.profilePage);
rescuerRoutes.put("/rescuer/profile", rescuer, c.updateProfile);
rescuerRoutes.put("/rescuer/availability", rescuer, c.setAvailability);

rescuerRoutes.get("/rescuer/cases", permit("cases.view"), c.cases);
rescuerRoutes.get("/rescuer/cases/:id", permit("cases.view"), c.caseDetail);
rescuerRoutes.get("/rescuer/history", permit("cases.view"), c.history);
