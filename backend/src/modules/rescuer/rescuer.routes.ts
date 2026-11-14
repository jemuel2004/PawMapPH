import { Router } from "express";
import { allow } from "@/middleware/auth";
import { rescuerController as c } from "./rescuer.controller";

export const rescuerRoutes = Router();
const rescuer = allow("rescuer");

rescuerRoutes.put("/rescuer/profile", rescuer, c.updateProfile);
rescuerRoutes.put("/rescuer/availability", rescuer, c.setAvailability);
rescuerRoutes.get("/rescuer/dashboard", c.dashboard);
rescuerRoutes.get("/rescuer/cases", c.cases);
rescuerRoutes.get("/rescuer/cases/:id", c.caseDetail);
rescuerRoutes.get("/rescuer/history", c.history);
rescuerRoutes.get("/rescuer/profile", c.profilePage);
