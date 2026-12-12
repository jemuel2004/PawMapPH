import { sql, type Db } from "@/config/database";
import { storage } from "@/lib/storage";

export type AttachmentEntity =
  | "rescue_report" | "rescue_update" | "lost_found" | "shelter_animal" | "shelter" | "vet_service" | "feedback"
  | "user_avatar" | "site_logo";

/** Rescue photos can show people's homes, so only the people handling the case see them. */
export const RESTRICTED_ENTITIES: AttachmentEntity[] = ["rescue_report", "rescue_update", "feedback"];

const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
/** The photo ids a form sent: real ids only, each once, at most twelve. */
const photoIds = (ids: string[]) => [...new Set(ids.filter((id) => UUID.test(id)).map((id) => id.toLowerCase()))].slice(0, 12);

/**
 * Deletes stored files that no record uses any more. Call it after the transaction that removed
 * them: until then the change can still be undone, and the photos would be gone.
 */
export async function deleteFiles(keys: string[]) {
  for (const key of keys) await storage.delete(key).catch((err) => console.warn(`[files] couldn't delete ${key}:`, err));
}

/** Links uploads made by this user to the record they were uploaded for. */
export async function claimAttachments(
  ids: string[],
  entityType: AttachmentEntity,
  entityId: string | number,
  userId: string,
  db: Db = sql,
) {
  const valid = photoIds(ids);
  if (!valid.length) return 0;
  const result = await db`
    UPDATE attachments SET entity_id = ${String(entityId)}, sort_order = array_position(${valid}::uuid[], id)
     WHERE id = ANY(${valid}::uuid[]) AND uploaded_by = ${userId} AND entity_type = ${entityType} AND entity_id IS NULL`;
  return result.count;
}

export type AttachmentRow = { id: string; file_name: string | null; width: number | null; height: number | null; created_at: Date };

export async function listAttachments(entityType: AttachmentEntity, entityId: string | number, db: Db = sql) {
  return db<AttachmentRow[]>`
    SELECT id, file_name, width, height, created_at FROM attachments
     WHERE entity_type = ${entityType} AND entity_id = ${String(entityId)}
     ORDER BY sort_order, created_at`;
}

export const fileUrl = (id: string) => `/api/files/${id}`;

/**
 * Makes an entity's photos exactly `ids`, in that order: claims new uploads, reorders kept ones
 * and removes the rest. Returns the stored files left over, for `deleteFiles` once this is saved.
 */
export async function syncAttachments(ids: string[], entityType: AttachmentEntity, entityId: string | number, userId: string, db: Db) {
  const valid = photoIds(ids);
  await claimAttachments(valid, entityType, entityId, userId, db);
  await db`
    UPDATE attachments SET sort_order = array_position(${valid}::uuid[], id)
     WHERE entity_type = ${entityType} AND entity_id = ${String(entityId)} AND id = ANY(${valid}::uuid[])`;
  const removed = await db<{ storage_key: string }[]>`
    DELETE FROM attachments
     WHERE entity_type = ${entityType} AND entity_id = ${String(entityId)} AND NOT (id = ANY(${valid}::uuid[]))
    RETURNING storage_key`;
  return removed.map((r) => r.storage_key);
}
