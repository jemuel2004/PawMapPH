import { Router } from "express";
import { mapController as c } from "./map.controller";

export const mapRoutes = Router();

mapRoutes.get("/tiles/observations/:z/:x/:y", c.tile);
mapRoutes.get("/map/observations/count", c.count);
// Fixed paths before the /map/:layer parameter route.
mapRoutes.get("/map/nearest", c.nearest);
mapRoutes.get("/map/stream", c.stream);
mapRoutes.get("/map/:layer", c.layer);
