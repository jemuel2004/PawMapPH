import type { Request, Response } from "express";
import { badRequest, notFound } from "@/utils/http-error";
import { parseQuery } from "@/utils/handlers";
import * as service from "./geo.service";
import { areasQuery, boundsQuery, locateQuery } from "./geo.validation";

const DAY = "public, max-age=86400";

export const geoController = {
  /**
   * Geographic reference lookups:
   *   ?op=locate&lat=&lng=          reverse geocode to region/province/city/barangay
   *   ?op=areas&level=&parent=      options for cascading selects
   *   ?op=bounds&level=&code=       bounding box to fit the map
   *   ?op=search&q=                 cities and barangays by name, then streets and places
   *   ?op=address&lat=&lng=         street address plus barangay, city and province
   */
  async lookup(req: Request, res: Response) {
    const op = req.query.op;
    if (op === "locate") {
      const { lat, lng } = parseQuery(locateQuery, req, "Invalid coordinates");
      res.json(await service.locate(lat, lng));
    } else if (op === "areas") {
      const { level, parent } = parseQuery(areasQuery, req, "Unknown level");
      const data = await service.areas(level, parent);
      if (!data) throw badRequest("This level needs a parent area");
      res.set("Cache-Control", DAY).json(data);
    } else if (op === "bounds") {
      const { level, code } = parseQuery(boundsQuery, req, "Invalid area");
      const bbox = await service.bounds(level, code);
      if (!bbox) throw notFound("Area not found");
      res.set("Cache-Control", DAY).json({ bbox });
    } else if (op === "address") {
      const { lat, lng } = parseQuery(locateQuery, req, "Invalid coordinates");
      res.set("Cache-Control", "public, max-age=3600").json(await service.address(lat, lng));
    } else if (op === "search") {
      res.json(await service.search(String(req.query.q ?? "").trim()));
    } else {
      throw badRequest("Unknown operation");
    }
  },

  async shapes(req: Request, res: Response) {
    res.set("Cache-Control", DAY).json(await service.shapes(req.query.level === "region" ? "region" : "province"));
  },
};
