import { Router } from "express";
import { exportsController as c } from "./exports.controller";

export const exportsRoutes = Router();

// Who may export what is decided per dataset (see lib/exports.ts).
exportsRoutes.get("/export", c.available);
exportsRoutes.get("/export/:dataset", c.download);
