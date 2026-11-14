import { sql } from "@/config/database";
import type { RescueDetail, TimelineEntry } from "@pawmap/shared/types";

export type { RescueDetail, TimelineEntry };


export async function getRescueDetail(id: number) {
  const [r] = await sql<RescueDetail[]>`
    SELECT r.*, rep.full_name AS reporter_name, rep.email AS reporter_email,
           coalesce(sp.common_name, sp.scientific_name) AS species_name, sp.slug AS species_slug,
           rg.name AS region_name, p.name AS province_name, c.name AS city_name, b.name AS barangay_name,
           res.full_name AS rescuer_name, res.phone AS rescuer_phone, rp.organization AS rescuer_org,
           sh.name AS outcome_shelter_name, sh.slug AS outcome_shelter_slug,
           vs.name AS outcome_service_name, vs.slug AS outcome_service_slug,
           rev.full_name AS reviewer_name, dup.reference_code AS duplicate_ref
      FROM rescue_reports r
      JOIN users rep ON rep.id = r.reporter_id
      LEFT JOIN species sp ON sp.id = r.species_id
      LEFT JOIN regions rg ON rg.code = r.region_code
      LEFT JOIN provinces p ON p.code = r.province_code
      LEFT JOIN cities c ON c.code = r.city_code
      LEFT JOIN barangays b ON b.code = r.barangay_code
      LEFT JOIN users res ON res.id = r.assigned_rescuer_id
      LEFT JOIN rescuer_profiles rp ON rp.user_id = r.assigned_rescuer_id
      LEFT JOIN shelters sh ON sh.id = r.outcome_shelter_id
      LEFT JOIN vet_services vs ON vs.id = r.outcome_service_id
      LEFT JOIN users rev ON rev.id = r.reviewed_by
      LEFT JOIN rescue_reports dup ON dup.id = r.duplicate_of
     WHERE r.id = ${id}`;
  return r ?? null;
}


export async function getRescueTimeline(reportId: number, includeInternal: boolean) {
  return sql<TimelineEntry[]>`
    SELECT u.id, u.kind, u.status_from, u.status_to, u.body, u.is_internal, u.created_at,
           u.author_id, a.full_name AS author_name, a.role AS author_role,
           coalesce((SELECT array_agg(at.id::text ORDER BY at.sort_order) FROM attachments at
                      WHERE at.entity_type = 'rescue_update' AND at.entity_id = u.id::text), '{}') AS photos
      FROM rescue_updates u
      LEFT JOIN users a ON a.id = u.author_id
     WHERE u.report_id = ${reportId} AND (${includeInternal} OR NOT u.is_internal)
     ORDER BY u.created_at, u.id`;
}

export async function getReportPhotos(reportId: number) {
  const rows = await sql<{ id: string }[]>`
    SELECT id FROM attachments WHERE entity_type = 'rescue_report' AND entity_id = ${String(reportId)} ORDER BY sort_order`;
  return rows.map((r) => r.id);
}

/** Rescuers ranked by distance from the report, with their current workload. */
export async function suggestRescuers(reportId: number) {
  return sql<{
    id: string; full_name: string; organization: string | null; availability: string; distance_km: number | null;
    within_coverage: boolean; active_cases: number; coverage_radius_km: number;
  }[]>`
    SELECT u.id, u.full_name, rp.organization, rp.availability, rp.coverage_radius_km,
           round((ST_Distance(rp.base_geom::geography, r.geom::geography) / 1000)::numeric, 1)::float AS distance_km,
           coalesce(ST_DWithin(rp.base_geom::geography, r.geom::geography, rp.coverage_radius_km * 1000), false) AS within_coverage,
           (SELECT count(*)::int FROM rescue_reports x WHERE x.assigned_rescuer_id = u.id AND x.status IN ('assigned', 'accepted', 'in_progress')) AS active_cases
      FROM users u
      JOIN rescuer_profiles rp ON rp.user_id = u.id
      CROSS JOIN (SELECT geom FROM rescue_reports WHERE id = ${reportId}) r
     WHERE u.role = 'rescuer' AND u.status = 'active'
     ORDER BY (rp.availability = 'off_duty'), distance_km NULLS LAST
     LIMIT 12`;
}
