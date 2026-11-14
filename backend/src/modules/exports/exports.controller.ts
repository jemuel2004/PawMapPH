import { pipeline } from "node:stream/promises";
import type { Request, Response } from "express";
import { requireUser } from "@/lib/auth";
import { EXPORTS } from "@/lib/exports";
import { query, searchParams } from "@/utils/handlers";
import * as service from "./exports.service";

export const exportsController = {
  /** GET /export — the datasets the signed-in user may download. */
  available: query(async () => {
    const user = await requireUser();
    return Object.entries(EXPORTS).filter(([, d]) => d.allowed(user)).map(([key, d]) => ({ key, title: d.title }));
  }),
  /** GET /export/:dataset?format=csv|xlsx&...filters */
  async download(req: Request, res: Response) {
    const user = await requireUser();
    const file = await service.exportDataset(String(req.params.dataset), searchParams(req), user);
    res
      .set("Content-Type", file.contentType)
      .set("Content-Disposition", `attachment; filename="${file.filename}"`)
      .set("Cache-Control", "no-store");
    await pipeline(file.stream, res).catch((err) => console.error("[export] stream failed:", err));
  },
};
