import { periodRange, type Bucket, type Period } from "@pawmap/shared/analytics";
import { sql } from "@/config/database";

export { minutesLabel, periodRange, PERIODS, readPeriod, type Period } from "@pawmap/shared/analytics";

const LABEL_FORMAT: Record<Bucket, string> = { day: "Mon DD", week: "Mon DD", month: "Mon YYYY", year: "YYYY" };

export type Filters = { period: Period; region: string | null };

/**
 * Rescue operations. "Received" counts reports by submission date; outcomes
 * and resolution counts use the date the case was closed, so a case reported
 * last month and resolved this week counts as resolved this week.
 */
export async function rescueAnalytics({ period, region }: Filters) {
  const { from, bucket } = periodRange(period);
  const inRegion = region ? sql`AND r.region_code = ${region}` : sql``;
  const created = from ? sql`AND r.created_at >= ${from}` : sql``;
  const closed = from ? sql`AND r.resolved_at >= ${from}` : sql``;
  const seriesStart = from
    ? sql`date_trunc(${bucket}, ${from}::timestamptz)`
    : sql`date_trunc(${bucket}, coalesce((SELECT min(created_at) FROM rescue_reports), now()))`;

  const [[totals], trend, outcomes, animals, situations, urgency, provinces] = await Promise.all([
    sql<{
      received: number; pending: number; rejected: number; cancelled: number; open: number; resolved: number;
      unable: number; with_outcome: number; animals_helped: number; review_min: number | null; accept_min: number | null; resolve_hours: number | null;
    }[]>`
      SELECT
        count(*) FILTER (WHERE true ${created})::int AS received,
        count(*) FILTER (WHERE r.status = 'pending' ${created})::int AS pending,
        count(*) FILTER (WHERE r.status = 'rejected' ${created})::int AS rejected,
        count(*) FILTER (WHERE r.status = 'cancelled' ${created})::int AS cancelled,
        count(*) FILTER (WHERE r.status IN ('approved', 'assigned', 'accepted', 'in_progress') ${created})::int AS open,
        count(*) FILTER (WHERE r.status = 'resolved' ${closed})::int AS resolved,
        count(*) FILTER (WHERE r.status = 'unable_to_locate' ${closed})::int AS unable,
        count(*) FILTER (WHERE r.status = 'resolved' AND r.outcome IS NOT NULL ${closed})::int AS with_outcome,
        coalesce(sum(r.animal_count) FILTER (WHERE r.status = 'resolved' AND r.outcome NOT IN ('deceased', 'other') ${closed}), 0)::int AS animals_helped,
        round((percentile_cont(0.5) WITHIN GROUP (ORDER BY extract(epoch FROM r.reviewed_at - r.created_at) / 60)
              FILTER (WHERE r.reviewed_at IS NOT NULL ${created}))::numeric, 0)::float8 AS review_min,
        round((percentile_cont(0.5) WITHIN GROUP (ORDER BY extract(epoch FROM r.accepted_at - r.assigned_at) / 60)
              FILTER (WHERE r.accepted_at IS NOT NULL AND r.assigned_at IS NOT NULL ${created}))::numeric, 0)::float8 AS accept_min,
        round((percentile_cont(0.5) WITHIN GROUP (ORDER BY extract(epoch FROM r.resolved_at - r.created_at) / 3600)
              FILTER (WHERE r.status = 'resolved' ${closed}))::numeric, 1)::float8 AS resolve_hours
      FROM rescue_reports r WHERE true ${inRegion}`,
    sql<{ label: string; received: number; resolved: number }[]>`
      WITH b AS (
        SELECT generate_series(${seriesStart}, date_trunc(${bucket}, now()), ${`1 ${bucket}`}::interval) AS t
      )
      SELECT to_char(b.t, ${LABEL_FORMAT[bucket]}) AS label,
             (SELECT count(*)::int FROM rescue_reports r WHERE r.created_at >= b.t AND r.created_at < b.t + ${`1 ${bucket}`}::interval ${inRegion}) AS received,
             (SELECT count(*)::int FROM rescue_reports r WHERE r.status = 'resolved' AND r.resolved_at >= b.t AND r.resolved_at < b.t + ${`1 ${bucket}`}::interval ${inRegion}) AS resolved
        FROM b ORDER BY b.t`,
    sql<{ key: string; value: number }[]>`
      SELECT coalesce(r.outcome, 'unrecorded') AS key, count(*)::int AS value FROM rescue_reports r
       WHERE r.status = 'resolved' ${closed} ${inRegion} GROUP BY 1 ORDER BY 2 DESC`,
    sql<{ key: string; value: number }[]>`
      SELECT r.animal_type AS key, count(*)::int AS value FROM rescue_reports r WHERE true ${created} ${inRegion} GROUP BY 1 ORDER BY 2 DESC`,
    sql<{ key: string; value: number }[]>`
      SELECT r.situation AS key, count(*)::int AS value FROM rescue_reports r WHERE true ${created} ${inRegion} GROUP BY 1 ORDER BY 2 DESC`,
    sql<{ key: string; received: number; resolved: number }[]>`
      SELECT r.urgency AS key, count(*) FILTER (WHERE true ${created})::int AS received,
             count(*) FILTER (WHERE r.status = 'resolved' ${closed})::int AS resolved
        FROM rescue_reports r WHERE true ${inRegion} GROUP BY 1`,
    sql<{ code: string; name: string; received: number; resolved: number }[]>`
      SELECT p.code, p.name,
             count(*) FILTER (WHERE true ${created})::int AS received,
             count(*) FILTER (WHERE r.status = 'resolved' ${closed})::int AS resolved
        FROM rescue_reports r JOIN provinces p ON p.code = r.province_code
       WHERE true ${inRegion} GROUP BY p.code, p.name`,
  ]);
  return { totals, trend, outcomes, animals, situations, urgency, provinces };
}

/**
 * Imported and contributed animal records (sightings, specimens, surveys).
 * These are observations of wildlife presence, not rescue events.
 */
export async function observationAnalytics({ period, region }: Filters) {
  const { from } = periodRange(period);
  const inRegion = region ? sql`AND o.region_code = ${region}` : sql``;
  const observed = from ? sql`AND o.observed_on >= ${from}::date` : sql``;
  const base = sql`o.status = 'active' ${observed} ${inRegion}`;
  // All-time trends by year since records go back decades.
  const unit: Bucket = period === "all" ? "year" : periodRange(period).bucket;

  const [[totals], trend, categories, basis, provinces, threatened] = await Promise.all([
    sql<{ records: number; verified: number; flagged: number; unverified: number; sensitive: number; species: number; sources: number; undated: number }[]>`
      SELECT count(*)::int AS records,
             count(*) FILTER (WHERE o.verification_status = 'verified')::int AS verified,
             count(*) FILTER (WHERE o.verification_status = 'flagged')::int AS flagged,
             count(*) FILTER (WHERE o.verification_status = 'unverified')::int AS unverified,
             count(*) FILTER (WHERE o.is_sensitive)::int AS sensitive,
             count(DISTINCT o.species_id)::int AS species,
             count(DISTINCT o.source_id)::int AS sources,
             (SELECT count(*)::int FROM observations o WHERE o.status = 'active' AND o.observed_on IS NULL ${inRegion}) AS undated
        FROM observations o WHERE ${base}`,
    sql<{ label: string; records: number }[]>`
      SELECT to_char(t, ${LABEL_FORMAT[unit]}) AS label, records FROM (
        SELECT date_trunc(${unit}, o.observed_on) AS t, count(*)::int AS records
          FROM observations o WHERE ${base} AND o.observed_on IS NOT NULL
           ${unit === "year" ? sql`AND o.observed_on >= (current_date - interval '30 years')` : sql``}
         GROUP BY 1
      ) x ORDER BY t`,
    sql<{ label: string; value: number }[]>`
      SELECT coalesce(c.name, 'Uncategorized') AS label, count(*)::int AS value
        FROM observations o LEFT JOIN animal_categories c ON c.id = o.category_id
       WHERE ${base} GROUP BY 1 ORDER BY 2 DESC LIMIT 12`,
    sql<{ key: string; value: number }[]>`
      SELECT coalesce(o.basis_of_record, 'UNKNOWN') AS key, count(*)::int AS value FROM observations o WHERE ${base} GROUP BY 1 ORDER BY 2 DESC`,
    sql<{ code: string; name: string; records: number }[]>`
      SELECT p.code, p.name, count(*)::int AS records
        FROM observations o JOIN provinces p ON p.code = o.province_code WHERE ${base} GROUP BY p.code, p.name`,
    sql<{ label: string; value: number }[]>`
      SELECT coalesce(s.common_name, s.scientific_name) || ' (' || s.iucn_status || ')' AS label, count(*)::int AS value
        FROM observations o JOIN species s ON s.id = o.species_id
       WHERE ${base} AND s.iucn_status IN ('CR', 'EN', 'VU')
       GROUP BY s.id ORDER BY 2 DESC LIMIT 10`,
  ]);
  return { totals, trend, categories, basis, provinces, threatened, unit };
}

/** Adoptions and lost-and-found activity. */
export async function communityAnalytics({ period, region }: Filters) {
  const { from } = periodRange(period);
  const shelterRegion = region ? sql`AND s.region_code = ${region}` : sql``;
  const lfRegion = region ? sql`AND l.region_code = ${region}` : sql``;
  const createdA = from ? sql`AND a.created_at >= ${from}` : sql``;
  const adopted = from ? sql`AND d.adopted_on >= ${from}::date` : sql``;
  const createdL = from ? sql`AND l.created_at >= ${from}` : sql``;

  const [[adoption], applications, [lostFound], [intake]] = await Promise.all([
    sql<{ completed: number; followups: number; concerns: number }[]>`
      SELECT count(DISTINCT d.id)::int AS completed,
             count(f.id)::int AS followups,
             count(f.id) FILTER (WHERE f.wellbeing IN ('concerns', 'returned'))::int AS concerns
        FROM adoptions d JOIN shelters s ON s.id = d.shelter_id
        LEFT JOIN adoption_followups f ON f.adoption_id = d.id
       WHERE true ${adopted} ${shelterRegion}`,
    sql<{ key: string; value: number }[]>`
      SELECT a.status AS key, count(*)::int AS value FROM adoption_applications a JOIN shelters s ON s.id = a.shelter_id
       WHERE true ${createdA} ${shelterRegion} GROUP BY 1`,
    sql<{ lost: number; found: number; reunited: number; active: number; median_days: number | null }[]>`
      SELECT count(*) FILTER (WHERE l.kind = 'lost')::int AS lost,
             count(*) FILTER (WHERE l.kind = 'found')::int AS found,
             count(*) FILTER (WHERE l.status = 'reunited')::int AS reunited,
             count(*) FILTER (WHERE l.status = 'active')::int AS active,
             round((percentile_cont(0.5) WITHIN GROUP (ORDER BY extract(epoch FROM l.resolved_at - l.created_at) / 86400)
                   FILTER (WHERE l.status = 'reunited' AND l.resolved_at IS NOT NULL))::numeric, 1)::float8 AS median_days
        FROM lost_found_reports l WHERE l.status <> 'rejected' ${createdL} ${lfRegion}`,
    sql<{ intakes: number; in_care: number; capacity: number }[]>`
      SELECT (SELECT count(*)::int FROM shelter_animals a JOIN shelters s ON s.id = a.shelter_id WHERE true ${from ? sql`AND a.intake_date >= ${from}::date` : sql``} ${shelterRegion}) AS intakes,
             (SELECT count(*)::int FROM shelter_animals a JOIN shelters s ON s.id = a.shelter_id
               WHERE a.status IN ('in_care', 'available', 'reserved') ${shelterRegion}) AS in_care,
             (SELECT coalesce(sum(s.capacity_total), 0)::int FROM shelters s WHERE s.verification_status = 'verified' ${shelterRegion}) AS capacity`,
  ]);
  return { adoption, applications, lostFound, intake };
}

