import { fail, parseInput, unexpected, type ActionResult } from "@pawmap/shared/action";
import { audit } from "@/lib/audit";
import { requireRole, type SessionUser } from "@/lib/auth";
import { can } from "@pawmap/shared/permissions";
import { RESCUER_AVAILABILITY_LABELS, RESCUER_SKILLS, type RescuerAvailability, RESCUE_OUTCOME_LABELS } from "@pawmap/shared/constants";
import { sql } from "@/config/database";
import { isWithinPhilippines } from "@/lib/geo";
import { profileSchema } from "./rescuer.validation";
import { getRescuerProfile, listRescuerCases, nearbyDestinations } from "@/database/queries/rescuer";
import { getReportPhotos, getRescueDetail, getRescueTimeline } from "@/database/queries/rescues";
import { notFound } from "@/utils/http-error";
import { likePattern, readListParams } from "@pawmap/shared/list-params";

export async function updateRescuerProfile(input: Record<string, unknown>): Promise<ActionResult> {
  const rescuer = await requireRole("rescuer");
  const parsed = parseInput(profileSchema, input);
  if (!parsed.success) return parsed.result;
  const d = parsed.data;
  const hasPoint = d.latitude != null && d.longitude != null;
  if (hasPoint && !isWithinPhilippines(d.latitude!, d.longitude!)) {
    return fail("Your base must be in the Philippines.", { latitude: "Pick a point in the Philippines" });
  }
  const skills = d.skills.filter((s) => s in RESCUER_SKILLS);
  try {
    await sql.begin(async (tx) => {
      await tx`UPDATE users SET full_name = ${d.fullName}, phone = ${d.phone ?? null} WHERE id = ${rescuer.id}`;
      await tx`
        INSERT INTO rescuer_profiles (user_id, organization, base_address, base_latitude, base_longitude, coverage_radius_km, availability, skills)
        VALUES (${rescuer.id}, ${d.organization ?? null}, ${d.baseAddress ?? null}, ${hasPoint ? d.latitude! : null}, ${hasPoint ? d.longitude! : null},
                ${d.coverage}, ${d.availability}, ${skills})
        ON CONFLICT (user_id) DO UPDATE SET organization = EXCLUDED.organization, base_address = EXCLUDED.base_address,
          base_latitude = EXCLUDED.base_latitude, base_longitude = EXCLUDED.base_longitude,
          coverage_radius_km = EXCLUDED.coverage_radius_km, availability = EXCLUDED.availability, skills = EXCLUDED.skills`;
    });
    await audit({ actor: rescuer, action: "account.profile_updated", entityType: "user", entityId: rescuer.id, summary: "Updated rescuer profile and coverage" });
    return { ok: true, message: "Profile saved. Administrators see your coverage when assigning cases." };
  } catch (err) {
    return unexpected(err, "updateRescuerProfile");
  }
}

export async function setAvailability(value: RescuerAvailability): Promise<ActionResult> {
  const rescuer = await requireRole("rescuer");
  if (!(value in RESCUER_AVAILABILITY_LABELS)) return fail("Choose a valid status.");
  await sql`
    INSERT INTO rescuer_profiles (user_id, availability) VALUES (${rescuer.id}, ${value})
    ON CONFLICT (user_id) DO UPDATE SET availability = EXCLUDED.availability`;
  return { ok: true, message: `You're now shown as ${RESCUER_AVAILABILITY_LABELS[value].toLowerCase()}.` };
}

/** Data for /rescuer. The case lists are empty for a role that doesn't include cases. */
export async function dashboard(user: SessionUser) {
  const seesCases = can(user, "cases.view");
  const [profile, cases, [stats], updates] = await Promise.all([
    getRescuerProfile(user.id),
    seesCases ? listRescuerCases(user.id, ["assigned", "accepted", "in_progress"]) : [],
    sql<{ resolved_month: number; resolved_total: number; animals: number; response_h: number | null }[]>`
      SELECT count(*) FILTER (WHERE status = 'resolved' AND resolved_at >= date_trunc('month', now()))::int AS resolved_month,
             count(*) FILTER (WHERE status = 'resolved')::int AS resolved_total,
             coalesce(sum(animal_count) FILTER (WHERE status = 'resolved' AND outcome NOT IN ('deceased', 'other')), 0)::int AS animals,
             (percentile_cont(0.5) WITHIN GROUP (ORDER BY extract(epoch FROM accepted_at - assigned_at) / 3600)
               FILTER (WHERE accepted_at IS NOT NULL AND assigned_at IS NOT NULL))::float8 AS response_h
        FROM rescue_reports WHERE assigned_rescuer_id = ${user.id}`,
    sql<{ id: number; report_id: number; reference_code: string; body: string | null; status_to: string | null; kind: string; author: string | null; author_role: string | null; created_at: Date }[]>`
      SELECT u.id, u.report_id, r.reference_code, u.body, u.status_to, u.kind, a.full_name AS author, a.role AS author_role, u.created_at
        FROM rescue_updates u
        JOIN rescue_reports r ON r.id = u.report_id
        LEFT JOIN users a ON a.id = u.author_id
       WHERE ${seesCases} AND r.assigned_rescuer_id = ${user.id} AND u.author_id IS DISTINCT FROM ${user.id} AND u.created_at > now() - interval '14 days'
       ORDER BY u.created_at DESC LIMIT 6`,
  ]);
  return { profile, cases, stats, updates };
}

/** Data for /rescuer/cases. */
export async function cases(user: SessionUser) {
  const ACTIVE = ["assigned", "accepted", "in_progress"];
  const [profile, all] = await Promise.all([getRescuerProfile(user.id), listRescuerCases(user.id, ACTIVE)]);
  return { profile, all };
}

/** Data for /rescuer/cases/[id]. */
export async function caseDetail(user: SessionUser, id: number) {
  const OPEN = ["assigned", "accepted", "in_progress"];
  const r = await getRescueDetail(Number(id));
  // Rescuers only see cases assigned to them (closed ones stay visible as history).
  if (!r || r.assigned_rescuer_id !== user.id) throw notFound();
  const open = OPEN.includes(r.status);
  const [timeline, photos, destinations, [distance]] = await Promise.all([
    getRescueTimeline(r.id, true),
    getReportPhotos(r.id),
    open ? nearbyDestinations(r.id) : Promise.resolve({ shelters: [], services: [] }),
    sql<{ km: number | null }[]>`
      SELECT round((ST_Distance(rp.base_geom::geography, r.geom::geography) / 1000)::numeric, 1)::float8 AS km
        FROM rescue_reports r, rescuer_profiles rp WHERE r.id = ${r.id} AND rp.user_id = ${user.id}`,
  ]);
  return { r, open, timeline, photos, destinations, distance };
}

/** Data for /rescuer/history. */
export async function history(user: SessionUser, sp: Record<string, string | undefined>) {
  const searchParams = sp;
  const p = readListParams(await searchParams, { sorts: ["closed"] as const, defaultSort: "closed" });
  const view = p.get("view") === "declined" ? "declined" : "closed";
  const outcome = p.get("outcome");
  const pattern = p.q ? likePattern(p.q) : null;

  const where = sql`
    r.assigned_rescuer_id = ${user.id} AND r.status IN ('resolved', 'unable_to_locate')
    ${outcome === "unable" ? sql`AND r.status = 'unable_to_locate'` : outcome && outcome in RESCUE_OUTCOME_LABELS ? sql`AND r.outcome = ${outcome}` : sql``}
    ${pattern ? sql`AND (r.reference_code ILIKE ${pattern} OR r.description ILIKE ${pattern} OR r.outcome_notes ILIKE ${pattern})` : sql``}`;

  const [[summary], monthly, outcomes, rows, [{ total }], declined] = await Promise.all([
    sql<{ resolved: number; unable: number; animals: number; median_h: number | null; declined: number }[]>`
      SELECT count(*) FILTER (WHERE status = 'resolved')::int AS resolved,
             count(*) FILTER (WHERE status = 'unable_to_locate')::int AS unable,
             coalesce(sum(animal_count) FILTER (WHERE status = 'resolved' AND outcome NOT IN ('deceased', 'other')), 0)::int AS animals,
             (percentile_cont(0.5) WITHIN GROUP (ORDER BY extract(epoch FROM resolved_at - coalesce(accepted_at, assigned_at)) / 3600)
               FILTER (WHERE status = 'resolved'))::float8 AS median_h,
             (SELECT count(*)::int FROM rescue_updates u WHERE u.author_id = ${user.id} AND u.kind = 'status' AND u.status_to = 'approved') AS declined
        FROM rescue_reports WHERE assigned_rescuer_id = ${user.id}`,
    sql<{ label: string; resolved: number }[]>`
      WITH m AS (SELECT generate_series(date_trunc('month', now()) - interval '11 months', date_trunc('month', now()), interval '1 month') AS t)
      SELECT to_char(m.t, 'Mon') AS label,
             (SELECT count(*)::int FROM rescue_reports r WHERE r.assigned_rescuer_id = ${user.id} AND r.status = 'resolved'
                AND r.resolved_at >= m.t AND r.resolved_at < m.t + interval '1 month') AS resolved
        FROM m ORDER BY m.t`,
    sql<{ key: string; value: number }[]>`
      SELECT outcome AS key, count(*)::int AS value FROM rescue_reports
       WHERE assigned_rescuer_id = ${user.id} AND status = 'resolved' AND outcome IS NOT NULL GROUP BY 1 ORDER BY 2 DESC`,
    view === "closed"
      ? sql<{ id: number; reference_code: string; animal_type: string; situation: string; animal_count: number; status: string; outcome: string | null; place: string | null; resolved_at: Date | null; hours: number | null }[]>`
          SELECT r.id, r.reference_code, r.animal_type, r.situation, r.animal_count, r.status, r.outcome, concat_ws(', ', c.name, pr.name) AS place, r.resolved_at,
                 (extract(epoch FROM r.resolved_at - coalesce(r.accepted_at, r.assigned_at)) / 3600)::float8 AS hours
            FROM rescue_reports r LEFT JOIN cities c ON c.code = r.city_code LEFT JOIN provinces pr ON pr.code = r.province_code
           WHERE ${where}
           ORDER BY r.resolved_at ${p.dir === "asc" ? sql`ASC` : sql`DESC`} NULLS LAST
           LIMIT ${p.size} OFFSET ${p.offset}`
      : Promise.resolve([]),
    view === "closed" ? sql<{ total: number }[]>`SELECT count(*)::int AS total FROM rescue_reports r WHERE ${where}` : Promise.resolve([{ total: 0 }]),
    view === "declined"
      ? sql<{ id: number; report_id: number; reference_code: string; animal_type: string; body: string | null; created_at: Date; current_status: string }[]>`
          SELECT u.id, r.id AS report_id, r.reference_code, r.animal_type, u.body, u.created_at, r.status AS current_status
            FROM rescue_updates u JOIN rescue_reports r ON r.id = u.report_id
           WHERE u.author_id = ${user.id} AND u.kind = 'status' AND u.status_to = 'approved'
           ORDER BY u.created_at DESC LIMIT 100`
      : Promise.resolve([]),
  ]);
  return { summary, monthly, outcomes, rows, total, declined };
}

/** Data for /rescuer/profile. */
export async function profilePage(user: SessionUser) {
  const [profile, [account]] = await Promise.all([
    getRescuerProfile(user.id),
    sql<{ phone: string | null }[]>`SELECT phone FROM users WHERE id = ${user.id}`,
  ]);
  return { profile, account };
}
