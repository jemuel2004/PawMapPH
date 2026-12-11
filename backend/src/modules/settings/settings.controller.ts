import fs from "node:fs";
import { pipeline } from "node:stream/promises";
import type { Request, Response } from "express";
import { action, body, intParam, query, queryRecord } from "@/utils/handlers";
import * as service from "./settings.service";
import { requireRole } from "@/lib/auth";
import { readImageFile } from "../files/image-upload";

export const settingsController = {
  publicSettings: query(() => service.publicSettings()),
  /** POST /admin/settings/logo — replace the site logo (multipart field "file": a square image cropped in the browser). */
  async uploadLogo(req: Request, res: Response) {
    const user = await requireRole("admin");
    const image = await readImageFile(req);
    res.json(await service.setLogo(user, image.filename, image.data));
  },
  removeLogo: action(() => service.removeLogo()),
  saveSystem: action((req) => service.saveSystemSettings(body(req))),
  saveSecurity: action((req) => service.saveSecuritySettings(body(req))),
  sendTestEmail: action(() => service.sendTestEmail()),
  saveBackupSchedule: action((req) => service.saveBackupSettings(body(req))),
  saveCategory: action((req) => service.saveCategory(body(req))),
  deleteCategory: action((req) => service.deleteCategory(intParam(req))),
  reassignAreas: action(() => service.reassignAreas()),
  createBackup: action(() => service.createBackup()),
  verifyBackup: action((req) => service.verifyBackupNow(intParam(req))),
  deleteBackup: action((req) => service.deleteBackup(intParam(req))),

  async downloadBackup(req: Request, res: Response) {
    const file = await service.backupDownload(intParam(req));
    res
      .set("Content-Type", "application/octet-stream")
      .set("Content-Length", String(file.size))
      .set("Content-Disposition", `attachment; filename="${file.name.replace(/"/g, "")}"`)
      .set("Cache-Control", "no-store");
    await pipeline(fs.createReadStream(file.path), res).catch((err) => console.error("[backups] download failed:", err));
  },
  adminGeneral: query(async () => service.adminGeneral()),
  adminSecurity: query(() => service.adminSecurity()),
  adminCategories: query(async () => service.adminCategories()),
  adminBackups: query(async () => service.adminBackups()),
  geography: query((req) => service.geography(queryRecord(req))),
};
