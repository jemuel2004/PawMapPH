import type { Request, Response } from "express";
import { query } from "@/utils/handlers";
import * as service from "./public.service";

export const publicController = {
  home: query(() => service.home()),
  mapFilters: query((req) => service.mapFilters(typeof req.query.species === "string" ? req.query.species : null)),
  /** GET /public/sitemap — addresses of every public record, for the web app's sitemap.xml. */
  async sitemap(_req: Request, res: Response) {
    res.set("Cache-Control", "public, max-age=3600").json(await service.sitemap());
  },
};
