import type { Request, Response } from "express";
import type { AttachmentEntity } from "@/lib/attachments";
import { getCurrentUser, requireUser } from "@/lib/auth";
import { uuidParam } from "@/utils/handlers";
import { HttpError, badRequest, notFound } from "@/utils/http-error";
import { readMultipart, toBuffer } from "@/utils/multipart";
import * as service from "./files.service";

export const filesController = {
  /** POST /uploads — one photo as multipart field "file", plus "entity". */
  async upload(req: Request, res: Response) {
    const user = await requireUser();
    await service.checkDailyUploadLimit(user.id);
    const { fields, file } = await readMultipart(req, { maxFileBytes: service.MAX_PHOTO_BYTES, handleFile: toBuffer });
    const entity = (fields.entity ?? "") as AttachmentEntity;
    if (!file || file.result.length === 0) throw badRequest("No file was received.");
    if (!service.UPLOAD_ENTITIES.has(entity)) throw badRequest("Unknown upload type.");
    if (file.truncated) throw new HttpError(413, `${file.filename} is larger than 10 MB.`);
    if (!service.ACCEPTED_PHOTO_TYPES.has(file.mimeType)) throw new HttpError(415, `${file.filename} isn't a JPG, PNG or WebP image.`);
    res.json(await service.savePhoto(user, entity, file.filename, file.result));
  },

  async removeUpload(req: Request, res: Response) {
    const user = await requireUser();
    await service.deleteUnattached(user, uuidParam(req));
    res.json({ ok: true });
  },

  async download(req: Request, res: Response) {
    const id = String(req.params.id ?? "");
    if (!/^[0-9a-f-]{36}$/i.test(id)) throw notFound();
    const file = await service.fileForViewer(id, await getCurrentUser());
    res
      .set("Content-Type", file.contentType)
      .set("Content-Length", String(file.data.length))
      .set("Cache-Control", file.cacheable ? "public, max-age=86400, immutable" : "private, max-age=3600")
      .send(file.data);
  },
};
