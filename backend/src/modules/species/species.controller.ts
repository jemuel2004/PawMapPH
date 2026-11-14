import type { Request, Response } from "express";
import { action, body, intParam, query, queryRecord } from "@/utils/handlers";
import * as service from "./species.service";

export const speciesController = {
  update: action((req) => service.updateSpecies(body(req))),
  refreshInfo: action((req) => service.refreshSpeciesInfo(intParam(req))),

  /** GET /species/search?q=&limit= (typeahead) */
  async search(req: Request, res: Response) {
    const q = String(req.query.q ?? "").trim();
    const limit = Math.min(20, Number(req.query.limit) || 8);
    res.set("Cache-Control", "public, max-age=60").json(await service.search(q, limit));
  },
  directory: query((req) => service.directory(queryRecord(req))),
  bySlug: query((req) => service.bySlug(String(req.params.slug))),
  adminSpecies: query((req) => service.adminSpecies(intParam(req))),
  adminList: query((req) => service.adminList(queryRecord(req))),
};
