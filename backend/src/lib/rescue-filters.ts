import { RESCUE_ANIMAL_TYPES, URGENCY_LABELS } from "@pawmap/shared/constants";
import { dateParam } from "@pawmap/shared/list-params";
import { sql } from "@/config/database";
import { contains } from "@/lib/search";

/** The tabs of the rescue list, and the statuses behind each. */
const GROUPS: Record<string, string[]> = {
  pending: ["pending"],
  approved: ["approved"],
  open: ["assigned", "accepted", "in_progress"],
  assigned: ["assigned"],
  resolved: ["resolved"],
  closed: ["unable_to_locate", "rejected", "cancelled"],
};

/** The rescue list's filters and search, shared with its download: `rescue_reports r` joined to its reporter `rep`. */
export function rescueListWhere(get: (key: string) => string | null) {
  const statuses = GROUPS[get("status") ?? ""];
  const [urgency, animal, province, q] = [get("urgency"), get("animal"), get("province"), get("q")];
  const [from, to] = [dateParam(get("from")), dateParam(get("to"))];
  return sql`
    TRUE
    ${statuses ? sql`AND r.status = ANY(${statuses})` : sql``}
    ${urgency && urgency in URGENCY_LABELS ? sql`AND r.urgency = ${urgency}` : sql``}
    ${animal && animal in RESCUE_ANIMAL_TYPES ? sql`AND r.animal_type = ${animal}` : sql``}
    ${province ? sql`AND r.province_code = ${province}` : sql``}
    ${from ? sql`AND r.created_at >= ${from}::date` : sql``}
    ${to ? sql`AND r.created_at < ${to}::date + 1` : sql``}
    ${q ? sql`AND (${contains(q, "r.reference_code", "r.description", "rep.full_name", "r.contact_phone")})` : sql``}`;
}
