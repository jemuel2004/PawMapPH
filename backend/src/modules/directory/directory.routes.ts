import { Router } from "express";
import { permit } from "@/middleware/auth";
import { directoryController as c } from "./directory.controller";

export const directoryRoutes = Router();

directoryRoutes.get("/directory/locator", c.locator);
directoryRoutes.get("/directory/shelters/:slug", c.shelterBySlug);
directoryRoutes.get("/directory/services/:slug", c.serviceBySlug);

directoryRoutes.get("/admin/shelters", permit("shelters.view"), c.adminShelters);
directoryRoutes.get("/admin/shelters/:id", permit("shelters.view"), c.adminShelter);
directoryRoutes.post("/admin/shelters", permit("shelters.create", "shelters.edit"), c.saveShelter);
directoryRoutes.post("/admin/shelters/:id/verification", permit("shelters.approve"), c.setShelterVerification);
directoryRoutes.post("/admin/shelters/:id/managers", permit("shelters.manage"), c.linkShelterManager);
directoryRoutes.delete("/admin/shelters/managers/:userId", permit("shelters.manage"), c.unlinkShelterManager);

directoryRoutes.get("/admin/services", permit("services.view"), c.adminServices);
directoryRoutes.get("/admin/services/:id", permit("services.view"), c.adminService);
directoryRoutes.post("/admin/services", permit("services.create", "services.edit"), c.saveService);
directoryRoutes.post("/admin/services/verification", permit("services.approve"), c.setServiceVerification);
