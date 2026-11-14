import { sql, type Db } from "@/config/database";

export type AttachmentEntity =
  | "rescue_report" | "rescue_update" | "lost_found" | "shelter_animal" | "shelter" | "vet_service" | "feedback"
  | "user_avatar" | "site_logo";

/** Rescue photos can show people's homes, so only the people handling the case see them. */
export const RESTRICTED_ENTITIES: AttachmentEntity[] = ["rescue_report", "rescue_update", "feedback"];

/** Links uploads made by this user to the record they were uploaded for. */
export async function claimAttachments(
  ids: string[],
  entityType: AttachmentEntity,
  entityId: string | number,
  userId: string,
  db: Db = sql,
) {
  const valid = ids.filter((id) => /^[0-9a-f-]{36}$/i.test(id)).slice(0, 12);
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
 * Makes an entity's photos exactly `ids`, in that order: claims new uploads,
 * reorders kept ones and deletes the rest (row and stored file).
 */
export async function syncAttachments(ids: string[], entityType: AttachmentEntity, entityId: string | number, userId: string, db: Db = sql) {
  const valid = ids.filter((id) => /^[0-9a-f-]{36}$/i.test(id)).slice(0, 12);
  await claimAttachments(valid, entityType, entityId, userId, db);
  await db`
    UPDATE attachments SET sort_order = array_position(${valid}::uuid[], id)
     WHERE entity_type = ${entityType} AND entity_id = ${String(entityId)} AND id = ANY(${valid}::uuid[])`;
  const removed = await db<{ storage_key: string }[]>`
    DELETE FROM attachments
     WHERE entity_type = ${entityType} AND entity_id = ${String(entityId)} AND NOT (id = ANY(${valid}::uuid[]))
    RETURNING storage_key`;
  const { storage } = await import("@/lib/storage");
  for (const r of removed) await storage.delete(r.storage_key).catch(() => {});
  return removed.length;
}
