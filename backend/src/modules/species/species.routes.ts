import { Router } from "express";
import { allow } from "@/middleware/auth";
import { speciesController as c } from "./species.controller";

export const speciesRoutes = Router();
const admin = allow("admin");

speciesRoutes.get("/species/search", c.search);
speciesRoutes.put("/admin/species", admin, c.update);
speciesRoutes.post("/admin/species/:id/refresh", admin, c.refreshInfo);
speciesRoutes.get("/species/directory", c.directory);
speciesRoutes.get("/species/by-slug/:slug", c.bySlug);
speciesRoutes.get("/admin/species/:id", allow("admin"), c.adminSpecies);
speciesRoutes.get("/admin/species", allow("admin"), c.adminList);
