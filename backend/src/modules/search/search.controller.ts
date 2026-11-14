import type { Request, Response } from "express";
import { getCurrentUser } from "@/lib/auth";
import * as service from "./search.service";

export const searchController = {
  /** GET /search?q= — quick search across the site for the search palette; results depend on who is asking. */
  async search(req: Request, res: Response) {
    const q = typeof req.query.q === "string" ? req.query.q.trim().slice(0, 80) : "";
    res.set("Cache-Control", "private, no-store").json(await service.quickSearch(q, await getCurrentUser()));
  },
};
