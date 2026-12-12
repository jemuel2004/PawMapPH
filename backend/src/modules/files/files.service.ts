import { randomUUID } from "node:crypto";
import sharp, { type OutputInfo } from "sharp";
import { can } from "@pawmap/shared/permissions";
import { sql, type Tx } from "@/config/database";
import { deleteFiles, RESTRICTED_ENTITIES, type AttachmentEntity } from "@/lib/attachments";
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
  try {
    await sql`
      INSERT INTO attachments (id, entity_type, storage_key, file_name, content_type, byte_size, width, height, visibility, uploaded_by)
      VALUES (${id}, ${entity}, ${key}, ${fileName.slice(0, 200)}, 'image/webp', ${output.info.size}, ${output.info.width},
              ${output.info.height}, ${RESTRICTED_ENTITIES.includes(entity) ? "restricted" : "public"}, ${user.id})`;
  } catch (err) {
    await deleteFiles([key]);
    throw err;
  }
  return { id, url: `/api/files/${id}`, width: output.info.width, height: output.info.height };
}

export type SquareImageKind = Extract<AttachmentEntity, "user_avatar" | "site_logo">;

/**
 * Puts a new profile photo or site logo in place of the one before. The browser has already
 * cropped it to a square; this re-encodes it at 512 × 512 (sharp at every size it is shown,
 * including high-density screens), keeps transparency and strips metadata.
 *
 * `swap` records the new image and returns the one it replaces. Both images change together, and
 * the old file goes once that is saved.
 */
export async function replaceSquareImage(
  user: SessionUser,
  kind: SquareImageKind,
  entityId: string,
  fileName: string,
  data: Buffer,
  swap: (tx: Tx, id: string) => Promise<string | null>,
) {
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
  try {
    const unused = await sql.begin(async (tx) => {
      await tx`
        INSERT INTO attachments (id, entity_type, entity_id, storage_key, file_name, content_type, byte_size, width, height, visibility, uploaded_by)
        VALUES (${id}, ${kind}, ${entityId}, ${key}, ${fileName.slice(0, 200)}, 'image/webp', ${output.info.size}, ${output.info.width},
                ${output.info.height}, 'public', ${user.id})`;
      return dropImage(tx, await swap(tx, id));
    });
    await deleteFiles(unused);
  } catch (err) {
    await deleteFiles([key]);
    throw err;
  }
  return { url: `/api/files/${id}` };
}

/** Removes a profile photo or logo that is no longer used. Returns its stored file, for `deleteFiles`. */
export async function dropImage(tx: Tx, id: string | null) {
  if (!id) return [];
  const rows = await tx<{ storage_key: string }[]>`DELETE FROM attachments WHERE id = ${id} RETURNING storage_key`;
  return rows.map((r) => r.storage_key);
}

/** Removes a photo the user uploaded but has not attached to a record yet. */
export async function deleteUnattached(user: SessionUser, id: string) {
  const [row] = await sql<{ storage_key: string }[]>`
    DELETE FROM attachments WHERE id = ${id} AND uploaded_by = ${user.id} AND entity_id IS NULL RETURNING storage_key`;
  if (!row) throw notFound("Photo not found or already attached.");
  await deleteFiles([row.storage_key]);
}

/**
 * A stored file, if this viewer may see it. Rescue photos can show people's
 * homes, so only the reporter, rescuers and the people who handle reports see them.
 * Answers 404 (not 403) so the file's existence isn't revealed.
 */
export async function fileForViewer(id: string, user: SessionUser | null) {
  const [file] = await sql<{ storage_key: string; content_type: string; visibility: string; entity_type: string; entity_id: string | null; uploaded_by: string | null }[]>`
    SELECT storage_key, content_type, visibility, entity_type, entity_id, uploaded_by FROM attachments WHERE id = ${id}`;
  if (!file) throw notFound();

  if (file.visibility === "restricted") {
    let allowed = user?.id === file.uploaded_by || can(user, file.entity_type === "feedback" ? "feedback.view" : "rescues.view");
    if (user && !allowed && file.entity_id && (file.entity_type === "rescue_report" || file.entity_type === "rescue_update")) {
      const reportId =
        file.entity_type === "rescue_report"
          ? file.entity_id
          : (await sql<{ report_id: number }[]>`SELECT report_id FROM rescue_updates WHERE id = ${file.entity_id}`)[0]?.report_id;
      if (reportId) {
        const [r] = await sql<{ ok: boolean }[]>`
          SELECT (reporter_id = ${user.id} OR (${can(user, "cases.view")} AND assigned_rescuer_id = ${user.id})
                  OR (${can(user, "rescue_locations.view")} AND status IN ('approved', 'assigned'))) AS ok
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
