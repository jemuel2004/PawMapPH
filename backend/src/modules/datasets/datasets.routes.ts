import { Router } from "express";
import { permit } from "@/middleware/auth";
import { datasetsController as c } from "./datasets.controller";

export const datasetsRoutes = Router();
const view = permit("datasets.view");
const manage = permit("datasets.manage");

// Import files (upload, live status, rejected rows, original file)
datasetsRoutes.post("/imports", permit("datasets.create"), c.upload);
datasetsRoutes.get("/imports/:id", view, c.status);
datasetsRoutes.get("/imports/:id/errors", view, c.errorsCsv);
datasetsRoutes.get("/imports/:id/file", view, c.originalFile);

datasetsRoutes.get("/admin/datasets", view, c.overview);
datasetsRoutes.get("/admin/sources", view, c.sources);
datasetsRoutes.post("/admin/sources", manage, c.saveSource);
datasetsRoutes.delete("/admin/sources/:id", manage, c.deleteSource);
datasetsRoutes.get("/admin/imports/:id", view, c.importDetail);
datasetsRoutes.post("/admin/imports/:id/cancel", manage, c.cancelImport);
datasetsRoutes.post("/admin/imports/:id/rerun", manage, c.rerunImport);
datasetsRoutes.get("/admin/jobs", view, c.jobs);
// Which of these may start a job depends on the job (see startMaintenanceJob).
datasetsRoutes.post("/admin/jobs", permit("datasets.manage", "records.approve", "rescues.approve", "species.edit"), c.startMaintenanceJob);
