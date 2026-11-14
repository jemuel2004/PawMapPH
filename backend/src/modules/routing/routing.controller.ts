import type { Request, Response } from "express";
import { findRoutes } from "@/lib/map-services";
import { parseQuery } from "@/utils/handlers";
import { routeQuery } from "./routing.validation";

export const routingController = {
  /** GET /routes?from=lng,lat&to=lng,lat&mode=driving|walking|cycling — up to three routes, fastest first. */
  async routes(req: Request, res: Response) {
    const { from, to, mode } = parseQuery(routeQuery, req, "Choose a start and a destination in the Philippines");
    const routes = await findRoutes(from, to, mode);
    res.set("Cache-Control", "private, max-age=300").json({ mode, routes, attribution: "Routes: OSRM, © OpenStreetMap contributors" });
  },
};
