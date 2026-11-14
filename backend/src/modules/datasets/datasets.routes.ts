import { Router } from "express";
import { allow } from "@/middleware/auth";
import { datasetsController as c } from "./datasets.controller";

export const datasetsRoutes = Router();
const admin = allow("admin");

// Import files (upload, live status, rejected rows, original file)
datasetsRoutes.post("/imports", admin, c.upload);
datasetsRoutes.get("/imports/:id", admin, c.status);
datasetsRoutes.get("/imports/:id/errors", admin, c.errorsCsv);
datasetsRoutes.get("/imports/:id/file", admin, c.originalFile);

datasetsRoutes.post("/admin/imports/:id/cancel", admin, c.cancelImport);
datasetsRoutes.post("/admin/imports/:id/rerun", admin, c.rerunImport);
datasetsRoutes.post("/admin/sources", admin, c.saveSource);
datasetsRoutes.delete("/admin/sources/:id", admin, c.deleteSource);
datasetsRoutes.post("/admin/jobs", admin, c.startMaintenanceJob);
datasetsRoutes.get("/admin/datasets", allow("admin"), c.overview);
datasetsRoutes.get("/admin/jobs", allow("admin"), c.jobs);
datasetsRoutes.get("/admin/sources", allow("admin"), c.sources);
datasetsRoutes.get("/admin/imports/:id", allow("admin"), c.importDetail);
