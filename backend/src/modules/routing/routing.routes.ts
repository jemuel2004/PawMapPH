import { Router } from "express";
import { routingController as c } from "./routing.controller";

export const routingRoutes = Router();

routingRoutes.get("/routes", c.routes);
