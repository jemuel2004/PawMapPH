import { pipeline } from "node:stream/promises";
import type { Request, Response } from "express";
import { requireRole } from "@/lib/auth";
import { getSettings } from "@/lib/settings";
import { storage } from "@/lib/storage";
import { action, body, intParam, parseBody, query } from "@/utils/handlers";
import { HttpError } from "@/utils/http-error";
import { readMultipart } from "@/utils/multipart";
import * as service from "./datasets.service";
import { maintenanceJobBody, rerunBody } from "./datasets.validation";

export const datasetsController = {
  cancelImport: action((req) => service.cancelImport(intParam(req))),
  rerunImport: action((req) => service.rerunImport(intParam(req), parseBody(rerunBody, req).dryRun)),
  saveSource: action((req) => service.saveSource(body(req))),
  deleteSource: action((req) => service.deleteSource(intParam(req))),
  startMaintenanceJob: action((req) => {
    const { type, entity } = parseBody(maintenanceJobBody, req, "Unknown job type");
    return service.startMaintenanceJob(type, entity);
  }),

  /** POST /imports — multipart: file, sourceId, mode, dryRun, mapping (JSON). */
  async upload(req: Request, res: Response) {
    const user = await requireRole("admin");
    const settings = await getSettings();
    const maxBytes = settings["imports.max_file_mb"] * 1024 * 1024;
    if (Number(req.get("content-length") ?? 0) > maxBytes + 1024 * 1024) {
      throw new HttpError(413, `Files larger than ${settings["imports.max_file_mb"]} MB can't be imported. Split the file and import the parts.`);
    }
    const { fields, file } = await readMultipart(req, {
      maxFileBytes: maxBytes,
      handleFile: async (stream, info) => {
        const { key, ext } = service.importKey(info.filename);
        const size = await storage.putStream(key, stream);
        return { key, size, ext };
      },
    });
    res.json(await service.queueImport(user, fields, file));
  },

  async status(req: Request, res: Response) {
    res.set("Cache-Control", "no-store").json(await service.importStatus(intParam(req)));
  },

  async errorsCsv(req: Request, res: Response) {
    const id = intParam(req);
    res.set("Content-Type", "text/csv; charset=utf-8").set("Content-Disposition", `attachment; filename="import-${id}-errors.csv"`);
    await pipeline(service.importErrorsCsv(id), res).catch((err) => console.error("[imports] errors CSV failed:", err));
  },

  async originalFile(req: Request, res: Response) {
    const file = await service.importFile(intParam(req));
    res.set("Content-Type", file.contentType).set("Content-Disposition", `attachment; filename="${file.name.replace(/"/g, "")}"`);
    await pipeline(file.stream, res).catch((err) => console.error("[imports] file download failed:", err));
  },
  overview: query(async () => service.overview()),
  jobs: query(async () => service.jobs()),
  sources: query(async () => service.sources()),
  importDetail: query((req) => service.importDetail(intParam(req), typeof req.query.code === "string" ? req.query.code : undefined, typeof req.query.page === "string" ? req.query.page : undefined)),
};
