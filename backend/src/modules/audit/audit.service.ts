import { auditWhere } from "@/lib/audit-filters";
import { sql } from "@/config/database";
import { readListParams } from "@pawmap/shared/list-params";

/** Data for /admin/audit. */
export async function adminList(sp: Record<string, string | undefined>) {
  const p = readListParams(sp, { sorts: ["created"] as const, defaultSort: "created", sizes: [50, 100, 200] });
  const where = auditWhere(p.get);
  const actor = p.get("actor");

  const [rows, [{ total }], [actorRow]] = await Promise.all([
    sql<{ id: number; actor_id: string | null; actor_label: string | null; actor_role: string | null; action: string; entity_type: string | null; entity_id: string | null; summary: string; details: unknown; ip: string | null; user_agent: string | null; created_at: Date }[]>`
      SELECT a.id, a.actor_id, a.actor_label, a.actor_role, a.action, a.entity_type, a.entity_id, a.summary, a.details,
             host(a.ip) AS ip, a.user_agent, a.created_at
        FROM audit_logs a WHERE TRUE ${where}
       ORDER BY a.created_at ${p.dir === "asc" ? sql`ASC` : sql`DESC`}, a.id DESC
       LIMIT ${p.size} OFFSET ${p.offset}`,
    sql<{ total: number }[]>`SELECT count(*)::int AS total FROM audit_logs a WHERE TRUE ${where}`,
    actor && /^[0-9a-f-]{36}$/i.test(actor) ? sql<{ full_name: string }[]>`SELECT full_name FROM users WHERE id = ${actor}` : Promise.resolve([] as { full_name: string }[]),
  ]);
  return { rows, total, actorRow };
}
