import type { Request } from "express";
import { HttpError, badRequest } from "@/utils/http-error";
import { readMultipart, toBuffer } from "@/utils/multipart";
import { ACCEPTED_PHOTO_TYPES, MAX_PHOTO_BYTES } from "./files.service";

/** Reads one image sent as multipart field "file" (profile photo, logo). */
export async function readImageFile(req: Request) {
  const { file } = await readMultipart(req, { maxFileBytes: MAX_PHOTO_BYTES, handleFile: toBuffer });
  if (!file || file.result.length === 0) throw badRequest("No image was received.");
  if (file.truncated) throw new HttpError(413, "The image is larger than 10 MB.");
  if (!ACCEPTED_PHOTO_TYPES.has(file.mimeType)) throw new HttpError(415, "Use a JPG, PNG or WebP image.");
  return { filename: file.filename, data: file.result };
}
