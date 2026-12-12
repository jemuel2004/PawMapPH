import { sql } from "@/config/database";
import { AUDIT_AREAS } from "@pawmap/shared/audit";
import { dateParam, likePattern } from "@pawmap/shared/list-params";

export { AUDIT_AREAS } from "@pawmap/shared/audit";

const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

/** WHERE conditions shared by the audit log page and its export. */
export function auditWhere(get: (key: string) => string | null) {
  const q = get("q");
  const area = get("area");
  const role = get("role");
  const actor = get("actor");
  const from = dateParam(get("from"));
  const to = dateParam(get("to"));
  const entity = get("entity");
  return sql`
    ${q ? sql`AND (a.summary ILIKE ${likePattern(q)} OR a.actor_label ILIKE ${likePattern(q)} OR a.entity_id = ${q} OR a.action = ${q})` : sql``}
    ${area && area in AUDIT_AREAS ? sql`AND a.action LIKE ${`${area}.%`}` : sql``}
    ${role === "system" ? sql`AND a.actor_id IS NULL` : role ? sql`AND a.actor_role = ${role}` : sql``}
    ${actor && UUID.test(actor) ? sql`AND a.actor_id = ${actor}` : sql``}
    ${entity ? sql`AND a.entity_type = ${entity}` : sql``}
    ${from ? sql`AND a.created_at >= ${from}::date` : sql``}
    ${to ? sql`AND a.created_at < ${to}::date + 1` : sql``}`;
}
