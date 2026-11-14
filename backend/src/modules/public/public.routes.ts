import { Router } from "express";
import { publicController as c } from "./public.controller";

export const publicRoutes = Router();

publicRoutes.get("/public/home", c.home);
publicRoutes.get("/public/map-filters", c.mapFilters);
publicRoutes.get("/public/sitemap", c.sitemap);
