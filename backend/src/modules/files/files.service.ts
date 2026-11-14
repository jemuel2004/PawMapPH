import { randomUUID } from "node:crypto";
import sharp, { type OutputInfo } from "sharp";
import { sql } from "@/config/database";
import { RESTRICTED_ENTITIES, type AttachmentEntity } from "@/lib/attachments";
import type { SessionUser } from "@/lib/auth";
import { datedKey, storage } from "@/lib/storage";
import { HttpError, notFound } from "@/utils/http-error";

export const MAX_PHOTO_BYTES = 10 * 1024 * 1024;
export const ACCEPTED_PHOTO_TYPES = new Set(["image/jpeg", "image/png", "image/webp"]);
export const UPLOAD_ENTITIES = new Set<AttachmentEntity>(["rescue_report", "rescue_update", "lost_found", "shelter_animal", "shelter", "vet_service", "feedback"]);

/** Limits abandoned uploads per user per day. */
export async function checkDailyUploadLimit(userId: string) {
  const [{ n }] = await sql<{ n: number }[]>`
    SELECT count(*)::int AS n FROM attachments WHERE uploaded_by = ${userId} AND created_at > now() - interval '1 day'`;
  if (n > 200) throw new HttpError(429, "You've reached today's upload limit.");
}

/**
 * Stores one photo, normalised (auto-rotated, max 1600 px, WebP) with all
 * metadata stripped, including GPS coordinates embedded by phone cameras.
 */
export async function savePhoto(user: SessionUser, entity: AttachmentEntity, fileName: string, data: Buffer) {
  let output: { data: Buffer; info: OutputInfo };
  try {
    output = await sharp(data, { failOn: "error" })
      .rotate()
      .resize({ width: 1600, height: 1600, fit: "inside", withoutEnlargement: true })
      .webp({ quality: 80 })
      .toBuffer({ resolveWithObject: true });
  } catch {
    throw new HttpError(422, `${fileName} couldn't be read as an image.`);
  }
  const id = randomUUID();
  const key = datedKey("uploads", id, "webp");
  await storage.put(key, output.data);
  await sql`
    INSERT INTO attachments (id, entity_type, storage_key, file_name, content_type, byte_size, width, height, visibility, uploaded_by)
    VALUES (${id}, ${entity}, ${key}, ${fileName.slice(0, 200)}, 'image/webp', ${output.info.size}, ${output.info.width},
            ${output.info.height}, ${RESTRICTED_ENTITIES.includes(entity) ? "restricted" : "public"}, ${user.id})`;
  return { id, url: `/api/files/${id}`, width: output.info.width, height: output.info.height };
}

export type SquareImageKind = Extract<AttachmentEntity, "user_avatar" | "site_logo">;

/**
 * Stores a profile photo or the site logo. The browser has already cropped it
 * to a square; this re-encodes it at 512 × 512 (sharp at every size it is shown,
 * including high-density screens), keeps transparency and strips metadata.
 */
export async function saveSquareImage(user: SessionUser, kind: SquareImageKind, entityId: string, fileName: string, data: Buffer) {
  let output: { data: Buffer; info: OutputInfo };
  try {
    output = await sharp(data, { failOn: "error" })
      .rotate()
      .resize(512, 512, { fit: "cover", position: "centre", kernel: "lanczos3" })
      .webp({ quality: 92, alphaQuality: 100, smartSubsample: true, effort: 5 })
      .toBuffer({ resolveWithObject: true });
  } catch {
    throw new HttpError(422, `${fileName} couldn't be read as an image.`);
  }
  const id = randomUUID();
  const key = datedKey(kind === "site_logo" ? "branding" : "avatars", id, "webp");
  await storage.put(key, output.data);
  await sql`
    INSERT INTO attachments (id, entity_type, entity_id, storage_key, file_name, content_type, byte_size, width, height, visibility, uploaded_by)
    VALUES (${id}, ${kind}, ${entityId}, ${key}, ${fileName.slice(0, 200)}, 'image/webp', ${output.info.size}, ${output.info.width},
            ${output.info.height}, 'public', ${user.id})`;
  return { id, url: `/api/files/${id}` };
}

/** Deletes an attachment and its stored file (used when a photo or logo is replaced). */
export async function deleteAttachment(id: string) {
  const [row] = await sql<{ storage_key: string }[]>`DELETE FROM attachments WHERE id = ${id} RETURNING storage_key`;
  if (row) await storage.delete(row.storage_key).catch(() => {});
}

/** Removes a photo the user uploaded but has not attached to a record yet. */
export async function deleteUnattached(user: SessionUser, id: string) {
  const [row] = await sql<{ storage_key: string }[]>`
    DELETE FROM attachments WHERE id = ${id} AND uploaded_by = ${user.id} AND entity_id IS NULL RETURNING storage_key`;
  if (!row) throw notFound("Photo not found or already attached.");
  await storage.delete(row.storage_key).catch(() => {});
}

/**
 * A stored file, if this viewer may see it. Rescue photos can show people's
 * homes, so only the reporter, the case's rescuer and admins see them.
 * Answers 404 (not 403) so the file's existence isn't revealed.
 */
export async function fileForViewer(id: string, user: SessionUser | null) {
  const [file] = await sql<{ storage_key: string; content_type: string; visibility: string; entity_type: string; entity_id: string | null; uploaded_by: string | null }[]>`
    SELECT storage_key, content_type, visibility, entity_type, entity_id, uploaded_by FROM attachments WHERE id = ${id}`;
  if (!file) throw notFound();

  if (file.visibility === "restricted") {
    let allowed = Boolean(user && (user.role === "admin" || user.id === file.uploaded_by));
    if (user && !allowed && file.entity_id && (file.entity_type === "rescue_report" || file.entity_type === "rescue_update")) {
      const reportId =
        file.entity_type === "rescue_report"
          ? file.entity_id
          : (await sql<{ report_id: number }[]>`SELECT report_id FROM rescue_updates WHERE id = ${file.entity_id}`)[0]?.report_id;
      if (reportId) {
        const [r] = await sql<{ ok: boolean }[]>`
          SELECT (reporter_id = ${user.id} OR assigned_rescuer_id = ${user.id}
                  OR (${user.role} = 'rescuer' AND status IN ('approved', 'assigned'))) AS ok
            FROM rescue_reports WHERE id = ${reportId}`;
        allowed = Boolean(r?.ok);
      }
    }
    if (!allowed) throw notFound();
  } else if (!file.entity_id) {
    // Unattached uploads are visible only to the uploader (form previews).
    if (!user || user.id !== file.uploaded_by) throw notFound();
  }

  let data: Buffer;
  try {
    data = await storage.get(file.storage_key);
  } catch {
    throw new HttpError(410, "File missing from storage");
  }
  return { data, contentType: file.content_type, cacheable: file.visibility === "public" && Boolean(file.entity_id) };
}
