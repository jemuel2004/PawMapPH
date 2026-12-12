import { Router } from "express";
import { permit } from "@/middleware/auth";
import { speciesController as c } from "./species.controller";

export const speciesRoutes = Router();

speciesRoutes.get("/species/search", c.search);
speciesRoutes.get("/species/directory", c.directory);
speciesRoutes.get("/species/by-slug/:slug", c.bySlug);
speciesRoutes.get("/admin/species", permit("species.view"), c.adminList);
speciesRoutes.get("/admin/species/:id", permit("species.view"), c.adminSpecies);
speciesRoutes.put("/admin/species", permit("species.edit"), c.update);
speciesRoutes.post("/admin/species/:id/refresh", permit("species.edit"), c.refreshInfo);
