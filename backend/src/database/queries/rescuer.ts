import { sql, type Db } from "@/config/database";
import type { RescuerProfile, RescuerCase } from "@pawmap/shared/types";

export type { RescuerProfile, RescuerCase };

/** Why someone can't stop being a rescuer yet: their open cases would have nobody looking after them. */
export async function openCasesProblem(userId: string, name: string, db: Db = sql) {
  const [{ n }] = await db<{ n: number }[]>`
    SELECT count(*)::int AS n FROM rescue_reports WHERE assigned_rescuer_id = ${userId} AND status IN ('assigned', 'accepted', 'in_progress')`;
  return n ? `${name} still has ${n} open rescue case${n === 1 ? "" : "s"}. Assign ${n === 1 ? "it" : "them"} to another rescuer first.` : null;
}


export async function getRescuerProfile(userId: string) {
  const [p] = await sql<RescuerProfile[]>`
    SELECT organization, base_address, base_latitude, base_longitude, coverage_radius_km, availability, skills
      FROM rescuer_profiles WHERE user_id = ${userId}`;
  return p ?? { organization: null, base_address: null, base_latitude: null, base_longitude: null, coverage_radius_km: 15, availability: "available", skills: [] };
}


const URGENCY_ORDER = sql`array_position(ARRAY['critical','high','medium','low']::text[], r.urgency)`;

/** Cases currently assigned to a rescuer, most urgent first, with distance from their base. */
export async function listRescuerCases(userId: string, statuses: string[]) {
  return sql<RescuerCase[]>`
    SELECT r.id, r.reference_code, r.animal_type, r.situation, r.urgency, r.status, r.animal_count, r.description,
           r.latitude, r.longitude, concat_ws(', ', b.name, c.name, p.name) AS place, r.landmark,
           CASE WHEN rp.base_geom IS NULL THEN NULL
                ELSE round((ST_Distance(rp.base_geom::geography, r.geom::geography) / 1000)::numeric, 1)::float8 END AS distance_km,
           r.assigned_at, r.accepted_at, r.started_at, r.created_at, r.updated_at
      FROM rescue_reports r
      LEFT JOIN rescuer_profiles rp ON rp.user_id = ${userId}
      LEFT JOIN barangays b ON b.code = r.barangay_code
      LEFT JOIN cities c ON c.code = r.city_code
      LEFT JOIN provinces p ON p.code = r.province_code
     WHERE r.assigned_rescuer_id = ${userId} AND r.status = ANY(${statuses})
     ORDER BY CASE r.status WHEN 'in_progress' THEN 0 WHEN 'accepted' THEN 1 ELSE 2 END, ${URGENCY_ORDER}, r.assigned_at`;
}

/** Shelters and clinics near a case, for recording where the animal went. */
export async function nearbyDestinations(reportId: number) {
  const [shelters, services] = await Promise.all([
    sql<{ id: string; name: string; distance_km: number; accepts_intake: boolean; capacity_available: number | null }[]>`
      SELECT s.id, s.name, round((ST_Distance(s.geom::geography, r.geom::geography) / 1000)::numeric, 1)::float8 AS distance_km,
             s.accepts_intake, s.capacity_available
        FROM shelters s CROSS JOIN (SELECT geom FROM rescue_reports WHERE id = ${reportId}) r
       WHERE s.verification_status = 'verified' AND s.geom IS NOT NULL
       ORDER BY s.geom <-> r.geom LIMIT 12`,
    sql<{ id: number; name: string; distance_km: number; service_type: string }[]>`
      SELECT v.id, v.name, round((ST_Distance(v.geom::geography, r.geom::geography) / 1000)::numeric, 1)::float8 AS distance_km, v.service_type
        FROM vet_services v CROSS JOIN (SELECT geom FROM rescue_reports WHERE id = ${reportId}) r
       WHERE v.is_active AND v.verification_status <> 'rejected'
       ORDER BY v.geom <-> r.geom LIMIT 15`,
  ]);
  return { shelters, services };
}
