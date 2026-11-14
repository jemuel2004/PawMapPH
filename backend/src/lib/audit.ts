import { sql, type Db } from "@/config/database";
import { requestIp, requestUserAgent } from "@/lib/request";

export type AuditActor = { id: string; fullName?: string; email?: string; role?: string } | null;

export type AuditEntry = {
  actor: AuditActor;
  action: string;
  entityType?: string;
  entityId?: string | number | null;
  summary: string;
  details?: Record<string, unknown>;
};

/** Client IP and user agent of the current request; null in the worker and scripts. */
function requestMeta() {
  return { ip: requestIp(), userAgent: requestUserAgent() };
}

/** Records an important action. Never throws: auditing must not break the operation. */
export async function audit(entry: AuditEntry, db: Db = sql) {
  try {
    const { ip, userAgent } = requestMeta();
    const label = entry.actor ? (entry.actor.fullName ?? entry.actor.email ?? null) : "System";
    await db`
      INSERT INTO audit_logs (actor_id, actor_label, actor_role, action, entity_type, entity_id, summary, details, ip, user_agent)
      VALUES (${entry.actor?.id ?? null}, ${label}, ${entry.actor?.role ?? null}, ${entry.action},
              ${entry.entityType ?? null}, ${entry.entityId === undefined || entry.entityId === null ? null : String(entry.entityId)},
              ${entry.summary}, ${entry.details ? db.json(entry.details as never) : null}, ${ip}, ${userAgent})`;
  } catch (err) {
    console.error("[audit] failed to record", entry.action, err);
  }
}
