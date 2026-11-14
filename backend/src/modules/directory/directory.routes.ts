import { Router } from "express";
import { allow } from "@/middleware/auth";
import { directoryController as c } from "./directory.controller";

export const directoryRoutes = Router();
const admin = allow("admin");

directoryRoutes.post("/admin/shelters", admin, c.saveShelter);
directoryRoutes.post("/admin/shelters/:id/verification", admin, c.setShelterVerification);
directoryRoutes.post("/admin/shelters/:id/managers", admin, c.linkShelterManager);
directoryRoutes.delete("/admin/shelters/managers/:userId", admin, c.unlinkShelterManager);
directoryRoutes.post("/admin/services", admin, c.saveService);
directoryRoutes.post("/admin/services/verification", admin, c.setServiceVerification);
directoryRoutes.get("/directory/locator", c.locator);
directoryRoutes.get("/directory/shelters/:slug", c.shelterBySlug);
directoryRoutes.get("/directory/services/:slug", c.serviceBySlug);
directoryRoutes.get("/admin/shelters", allow("admin"), c.adminShelters);
directoryRoutes.get("/admin/shelters/:id", allow("admin"), c.adminShelter);
directoryRoutes.get("/admin/services", allow("admin"), c.adminServices);
directoryRoutes.get("/admin/services/:id", allow("admin"), c.adminService);
