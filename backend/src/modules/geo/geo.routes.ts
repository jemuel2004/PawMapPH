import { Router } from "express";
import { geoController as c } from "./geo.controller";

export const geoRoutes = Router();

geoRoutes.get("/geo", c.lookup);
geoRoutes.get("/geo/shapes", c.shapes);
