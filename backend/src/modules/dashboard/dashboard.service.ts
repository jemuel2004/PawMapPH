import { sql } from "@/config/database";
import type { SessionUser } from "@/lib/auth";
import { listProvinces } from "@/lib/geo";
import { likePattern, readListParams } from "@pawmap/shared/list-params";

/** Unread notifications for the header bell. */
export async function unreadCount(userId: string) {
  const [row] = await sql<{ n: number }[]>`SELECT count(*)::int AS n FROM notifications WHERE user_id = ${userId} AND read_at IS NULL`;
  return row.n;
}

/** Badge counts for a dashboard's sidebar. */
export async function navCounts(area: "admin" | "rescuer" | "shelter", user: SessionUser): Promise<Record<string, number>> {
  if (area === "admin") {
    const [row] = await sql<Record<string, number>[]>`
      SELECT
        (SELECT count(*)::int FROM rescue_reports WHERE status IN ('pending', 'approved')) AS rescues,
        (SELECT count(*)::int FROM lost_found_reports WHERE status = 'pending') AS "lostFound",
        (SELECT count(*)::int FROM feedback_reports WHERE status IN ('open', 'in_review')) AS feedback,
        (SELECT count(*)::int FROM duplicate_candidates WHERE status = 'pending') AS duplicates,
        ((SELECT count(*) FROM shelters WHERE verification_status = 'pending')
          + (SELECT count(*) FROM observations WHERE verification_status = 'flagged'))::int AS verification`;
    return row;
  }
  if (area === "rescuer") {
    const [row] = await sql<Record<string, number>[]>`
      SELECT
        (SELECT count(*)::int FROM rescue_reports WHERE assigned_rescuer_id = ${user.id}
           AND status IN ('assigned', 'accepted', 'in_progress')) AS active,
        (SELECT count(*)::int FROM notifications WHERE user_id = ${user.id} AND read_at IS NULL) AS unread`;
    return row;
  }
  const [row] = await sql<Record<string, number>[]>`
    SELECT
      (SELECT count(*)::int FROM adoption_applications WHERE shelter_id = ${user.shelterId}::uuid
         AND status IN ('submitted', 'under_review')) AS applications,
      (SELECT count(*)::int FROM notifications WHERE user_id = ${user.id} AND read_at IS NULL) AS unread`;
  return row;
}

/** Data for /admin. */
export async function adminDashboard() {
  const [[q], [s], weekly, categories, activity] = await Promise.all([
    sql<Record<string, number>[]>`
      SELECT
        (SELECT count(*)::int FROM rescue_reports WHERE status = 'pending') AS pending_reports,
        (SELECT count(*)::int FROM rescue_reports WHERE status = 'pending' AND urgency IN ('high', 'critical')) AS urgent_pending,
        (SELECT count(*)::int FROM rescue_reports WHERE status = 'approved' AND assigned_rescuer_id IS NULL) AS unassigned,
        (SELECT count(*)::int FROM rescue_reports WHERE status = 'assigned' AND assigned_at < now() - interval '6 hours') AS stale_assignments,
        (SELECT count(*)::int FROM shelters WHERE verification_status = 'pending') AS pending_shelters,
        (SELECT count(*)::int FROM vet_services WHERE verification_status = 'pending') AS pending_services,
        (SELECT count(*)::int FROM lost_found_reports WHERE status = 'pending') AS pending_lostfound,
        (SELECT count(*)::int FROM feedback_reports WHERE status IN ('open', 'in_review')) AS open_feedback,
        (SELECT count(*)::int FROM duplicate_candidates WHERE status = 'pending') AS duplicates,
        (SELECT count(*)::int FROM observations WHERE verification_status = 'flagged') AS flagged_records,
        (SELECT count(*)::int FROM import_jobs WHERE status IN ('completed_with_errors', 'failed') AND created_at > now() - interval '30 days') AS import_problems`,
    sql<Record<string, number>[]>`
      SELECT
        (SELECT count(*)::int FROM observations WHERE status = 'active') AS records,
        (SELECT count(*)::int FROM species WHERE observation_count > 0) AS species,
        (SELECT count(*)::int FROM rescue_reports WHERE status IN ('approved', 'assigned', 'accepted', 'in_progress')) AS active_cases,
        (SELECT count(*)::int FROM rescue_reports WHERE status = 'resolved' AND resolved_at >= date_trunc('month', now())) AS resolved_month,
        (SELECT count(*)::int FROM adoptions WHERE adopted_on >= date_trunc('month', now())::date) AS adoptions_month,
        (SELECT count(*)::int FROM users WHERE status = 'active') AS users`,
    sql<{ label: string; submitted: number; resolved: number }[]>`
      WITH weeks AS (
        SELECT generate_series(date_trunc('week', now()) - interval '11 weeks', date_trunc('week', now()), interval '1 week') AS wk
      )
      SELECT to_char(w.wk, 'Mon DD') AS label,
             (SELECT count(*)::int FROM rescue_reports r WHERE r.created_at >= w.wk AND r.created_at < w.wk + interval '1 week') AS submitted,
             (SELECT count(*)::int FROM rescue_reports r WHERE r.resolved_at >= w.wk AND r.resolved_at < w.wk + interval '1 week' AND r.status = 'resolved') AS resolved
        FROM weeks w ORDER BY w.wk`,
    sql<{ label: string; value: number }[]>`
      SELECT coalesce(c.name, 'Uncategorized') AS label, count(*)::int AS value
        FROM observations o LEFT JOIN animal_categories c ON c.id = o.category_id
       WHERE o.status = 'active' GROUP BY 1 ORDER BY 2 DESC LIMIT 10`,
    sql<{ id: number; actor_label: string | null; summary: string; created_at: Date }[]>`
      SELECT id, actor_label, summary, created_at FROM audit_logs
       WHERE action NOT IN ('auth.login', 'auth.logout') ORDER BY created_at DESC LIMIT 8`,
  ]);
  return { q, s, weekly, categories, activity };
}

/** Data for /admin/verification: queue sizes plus the rows of the open tab. */
export async function verificationQueue(sp: Record<string, string | undefined>) {
  const p = readListParams(sp, { sorts: ["created"] as const, defaultSort: "created", sizes: [50, 100] });
  const tab = p.get("tab") ?? "rescues";
  const [c] = await sql<Record<string, number>[]>`
    SELECT (SELECT count(*)::int FROM rescue_reports WHERE status = 'pending') AS rescues,
           (SELECT count(*)::int FROM shelters WHERE verification_status = 'pending') AS shelters,
           (SELECT count(*)::int FROM vet_services WHERE verification_status = 'pending') AS services,
           (SELECT count(*)::int FROM observations WHERE verification_status = 'flagged') AS records,
           (SELECT count(*)::int FROM lost_found_reports WHERE status = 'pending') AS lostfound`;
  if (tab === "shelters") {
    const rows = await sql<{ id: string; name: string; org_type: string; place: string | null; created_at: Date; source: string | null; phone: string | null; managers: string | null }[]>`
      SELECT s.id, s.name, s.org_type, concat_ws(', ', c.name, pr.name) AS place, s.created_at, ds.name AS source, s.phone,
             (SELECT string_agg(u.full_name, ', ') FROM users u WHERE u.shelter_id = s.id) AS managers
        FROM shelters s LEFT JOIN cities c ON c.code = s.city_code LEFT JOIN provinces pr ON pr.code = s.province_code
        LEFT JOIN data_sources ds ON ds.id = s.source_id
       WHERE s.verification_status = 'pending' ORDER BY (s.source_id IS NULL OR ds.slug = 'pawmap-demo') DESC, s.created_at`;
    return { c, shelters: rows };
  }
  if (tab === "services") {
    const province = p.get("province");
    const pattern = p.q ? likePattern(p.q) : null;
    const where = sql`v.verification_status = 'pending' ${province ? sql`AND v.province_code = ${province}` : sql``}
      ${pattern ? sql`AND (v.name ILIKE ${pattern} OR v.address ILIKE ${pattern})` : sql``}`;
    const [rows, [{ total }], provinces] = await Promise.all([
      sql<{ id: number; name: string; service_type: string; place: string | null; phone: string | null; hours: string | null; source_url: string | null }[]>`
        SELECT v.id, v.name, v.service_type, concat_ws(', ', c.name, pr.name) AS place, v.phone, v.operating_hours AS hours, v.source_url
          FROM vet_services v LEFT JOIN cities c ON c.code = v.city_code LEFT JOIN provinces pr ON pr.code = v.province_code
         WHERE ${where} ORDER BY pr.name NULLS LAST, v.name LIMIT ${p.size} OFFSET ${p.offset}`,
      sql<{ total: number }[]>`SELECT count(*)::int AS total FROM vet_services v WHERE ${where}`,
      listProvinces(),
    ]);
    return { c, services: rows, total, provinces };
  }
  if (tab === "records") {
    const [rows, [{ total }]] = await Promise.all([
      sql<{ id: string; scientific_name: string; common_name: string | null; observed_on: string | null; place: string | null; note: string | null; verification_status: string }[]>`
        SELECT o.id::text, o.scientific_name, coalesce(s.common_name, o.common_name) AS common_name, o.observed_on::text,
               concat_ws(', ', c.name, pr.name) AS place, o.verification_note AS note, o.verification_status
          FROM observations o LEFT JOIN species s ON s.id = o.species_id
          LEFT JOIN cities c ON c.code = o.city_code LEFT JOIN provinces pr ON pr.code = o.province_code
         WHERE o.verification_status = 'flagged' ORDER BY o.verified_at DESC NULLS LAST LIMIT ${p.size} OFFSET ${p.offset}`,
      sql<{ total: number }[]>`SELECT count(*)::int AS total FROM observations WHERE verification_status = 'flagged'`,
    ]);
    return { c, records: rows, total };
  }
  if (tab === "lostfound") {
    const rows = await sql<{ id: number; reference_code: string; kind: string; pet_name: string | null; animal_type: string; color: string; status: string; created_at: Date; reporter: string }[]>`
      SELECT l.id, l.reference_code, l.kind, l.pet_name, l.animal_type, l.color, l.status, l.created_at, u.full_name AS reporter
        FROM lost_found_reports l JOIN users u ON u.id = l.reporter_id WHERE l.status = 'pending' ORDER BY l.created_at`;
    return { c, lostfound: rows };
  }
  const rows = await sql<{ id: number; reference_code: string; animal_type: string; urgency: string; status: string; place: string | null; created_at: Date }[]>`
    SELECT r.id, r.reference_code, r.animal_type, r.urgency, r.status, concat_ws(', ', c.name, pr.name) AS place, r.created_at
      FROM rescue_reports r LEFT JOIN cities c ON c.code = r.city_code LEFT JOIN provinces pr ON pr.code = r.province_code
     WHERE r.status = 'pending'
     ORDER BY array_position(ARRAY['critical','high','medium','low']::text[], r.urgency), r.created_at`;
  return { c, rescues: rows };
}
