import fs from "node:fs";
import { pipeline } from "node:stream/promises";
import type { Request, Response } from "express";
import { action, body, intParam, query, queryRecord } from "@/utils/handlers";
import * as service from "./settings.service";
import { requirePermission } from "@/lib/auth";
import { readImageFile } from "../files/image-upload";

export const settingsController = {
  publicSettings: query(() => service.publicSettings()),
  /** POST /admin/settings/logo — replace the site logo (multipart field "file": a square image cropped in the browser). */
  async uploadLogo(req: Request, res: Response) {
    const user = await requirePermission("settings.manage");
    const image = await readImageFile(req);
    res.json(await service.setLogo(user, image.filename, image.data));
  },
  removeLogo: action(() => service.removeLogo()),
  saveSystem: action((req) => service.saveSystemSettings(body(req))),
  saveSecurity: action((req) => service.saveSecuritySettings(body(req))),
  sendTestEmail: action(() => service.sendTestEmail()),
  saveMail: action((req) => service.saveMailSettings(body(req))),
  removeMail: action(() => service.removeMailSettings()),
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
      .attachment(file.name)
      .set("Content-Type", "application/octet-stream")
      .set("Content-Length", String(file.size))
      .set("Cache-Control", "no-store");
    await pipeline(fs.createReadStream(file.path), res).catch((err) => console.error("[backups] download failed:", err));
  },
  adminGeneral: query(async () => service.adminGeneral()),
  adminSecurity: query(() => service.adminSecurity()),
  adminMail: query(() => service.adminMail()),
  adminCategories: query(async () => service.adminCategories()),
  adminBackups: query(async () => service.adminBackups()),
  geography: query((req) => service.geography(queryRecord(req))),
};
