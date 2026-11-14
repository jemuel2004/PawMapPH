import { RESCUE_OPEN_STATUSES } from "@pawmap/shared/constants";
import { sql, type Db } from "@/config/database";

// Specimens and samples (museum lots, eDNA, barcoding) legitimately share a
// place, date and collector, so only sightings are compared.
const SIGHTINGS = ["HUMAN_OBSERVATION", "OBSERVATION", "OCCURRENCE"];

/**
 * Flags observation records that are probably the same sighting entered twice:
 * same species, within `radiusM` metres and `days` days, and either the same
 * observer or the same sighting arriving from two different sources.
 * Each suspect is linked to the earliest matching record only, so a group of
 * N copies yields N-1 review items instead of every pairwise combination.
 * Candidates are narrowed by species and date first (btree), then distance.
 */
export async function detectObservationDuplicates(
  opts: { jobId?: number | null; radiusM: number; days: number },
  db: Db = sql,
) {
  const jobId = opts.jobId ?? null;
  const result = await db`
    WITH cand AS (
      SELECT m.id AS rec_a, a.id AS rec_b, m.dist, m.days, m.same_observer, m.cross_source, m.same_point
        FROM observations a
        CROSS JOIN LATERAL (
          SELECT b.id,
                 ST_Distance(a.geom::geography, b.geom::geography) AS dist,
                 abs(a.observed_on - b.observed_on) AS days,
                 (a.recorded_by IS NOT NULL AND a.recorded_by = b.recorded_by) AS same_observer,
                 (a.source_id <> b.source_id) AS cross_source,
                 (a.latitude = b.latitude AND a.longitude = b.longitude) AS same_point
            FROM observations b
           WHERE b.species_id = a.species_id
             AND b.id < a.id
             AND b.observed_on BETWEEN a.observed_on - ${opts.days}::int AND a.observed_on + ${opts.days}::int
             AND b.status = 'active'
             AND b.duplicate_of IS NULL
             AND coalesce(b.basis_of_record, 'HUMAN_OBSERVATION') = ANY(${SIGHTINGS})
             AND ((a.recorded_by IS NOT NULL AND a.recorded_by = b.recorded_by) OR a.source_id <> b.source_id)
             AND ST_DWithin(a.geom::geography, b.geom::geography, ${opts.radiusM})
           ORDER BY b.id
           LIMIT 1
        ) m
       WHERE a.status = 'active'
         AND a.duplicate_of IS NULL
         AND a.species_id IS NOT NULL
         AND a.observed_on IS NOT NULL
         AND coalesce(a.basis_of_record, 'HUMAN_OBSERVATION') = ANY(${SIGHTINGS})
         AND (${jobId}::int IS NULL OR a.import_job_id = ${jobId}::int)
    )
    INSERT INTO duplicate_candidates (entity_type, record_a, record_b, distance_m, days_apart, score, reasons)
    SELECT 'observation', rec_a, rec_b, dist, days,
           round((0.5 * (1 - dist / ${opts.radiusM}::float8)
                + 0.3 * (1 - days::float8 / (${opts.days}::int + 1))
                + CASE WHEN same_observer THEN 0.2 ELSE 0 END)::numeric, 2),
           array_remove(ARRAY[
             'Same species',
             CASE WHEN same_point THEN 'Identical coordinates' ELSE round(dist)::text || ' m apart' END,
             CASE WHEN days = 0 THEN 'Same date' ELSE days::text || ' day(s) apart' END,
             CASE WHEN same_observer THEN 'Same observer' END,
             CASE WHEN cross_source THEN 'Different data sources' END
           ], NULL)
      FROM cand
    ON CONFLICT (entity_type, record_a, record_b) DO NOTHING`;
  return result.count;
}

/**
 * Flags open rescue reports near a given report (same animal type, close in
 * space and time) so two people reporting one dog do not trigger two rescues.
 */
export async function detectRescueDuplicates(
  opts: { reportId?: number | null; radiusM: number; hours: number },
  db: Db = sql,
) {
  const reportId = opts.reportId ?? null;
  const result = await db`
    WITH cand AS (
      SELECT DISTINCT ON (least(a.id, b.id), greatest(a.id, b.id))
             least(a.id, b.id) AS rec_a, greatest(a.id, b.id) AS rec_b,
             ST_Distance(a.geom::geography, b.geom::geography) AS dist,
             abs(extract(epoch FROM a.created_at - b.created_at)) / 3600 AS hours,
             (a.reporter_id = b.reporter_id) AS same_reporter,
             (a.situation = b.situation) AS same_situation
        FROM rescue_reports a
        JOIN rescue_reports b
          ON b.id <> a.id
         AND b.animal_type = a.animal_type
         AND b.status NOT IN ('rejected', 'cancelled')
         AND b.duplicate_of IS NULL
         AND b.created_at BETWEEN a.created_at - make_interval(hours => ${opts.hours}::int)
                              AND a.created_at + make_interval(hours => ${opts.hours}::int)
         AND ST_DWithin(a.geom::geography, b.geom::geography, ${opts.radiusM})
       WHERE a.status NOT IN ('rejected', 'cancelled')
         AND a.duplicate_of IS NULL
         AND (${reportId}::int IS NULL OR a.id = ${reportId}::int)
    )
    INSERT INTO duplicate_candidates (entity_type, record_a, record_b, distance_m, days_apart, score, reasons)
    SELECT 'rescue_report', rec_a, rec_b, dist, hours / 24,
           round((0.5 * (1 - dist / ${opts.radiusM}::float8)
                + 0.3 * (1 - hours / (${opts.hours}::int + 1))
                + CASE WHEN same_situation THEN 0.2 ELSE 0 END)::numeric, 2),
           array_remove(ARRAY[
             'Same animal type',
             round(dist)::text || ' m apart',
             CASE WHEN hours < 1 THEN 'Reported within the hour' ELSE round(hours)::text || ' h apart' END,
             CASE WHEN same_situation THEN 'Same situation' END,
             CASE WHEN same_reporter THEN 'Same reporter' END
           ], NULL)
      FROM cand
    ON CONFLICT (entity_type, record_a, record_b) DO NOTHING`;
  return result.count;
}

// --- Refused at entry -------------------------------------------------------------
// Exact repeats never reach the database. Near matches, which may be a different
// animal, are still flagged for review by the detectors above.

type Sighting = {
  speciesId: number | null;
  latitude: number;
  longitude: number;
  observedOn: string | null;
  recordedBy: string | null;
  basisOfRecord?: string | null;
};

/** Only dated, named sightings of a known species can be compared. */
function comparable(s: Sighting) {
  return Boolean(s.speciesId && s.observedOn && s.recordedBy?.trim()) && SIGHTINGS.includes(s.basisOfRecord ?? "HUMAN_OBSERVATION");
}

/**
 * The stored record a sighting repeats exactly (same species, coordinates, date
 * and observer), or null. `exceptId` skips the record being edited.
 */
export async function findRepeatObservation(s: Sighting & { exceptId?: string | number | null }, db: Db = sql) {
  if (!comparable(s)) return null;
  const except = s.exceptId == null ? null : String(s.exceptId);
  const [row] = await db<{ id: string }[]>`
    SELECT id::text FROM observations
     WHERE species_id = ${s.speciesId} AND observed_on = ${s.observedOn} AND status = 'active' AND duplicate_of IS NULL
       AND latitude = ${s.latitude} AND longitude = ${s.longitude} AND recorded_by = ${s.recordedBy}
       AND (${except}::bigint IS NULL OR id <> ${except}::bigint)
     ORDER BY id LIMIT 1`;
  return row?.id ?? null;
}

type ImportRow = {
  species_id: number | null;
  latitude: number;
  longitude: number;
  observed_on: string | null;
  recorded_by: string | null;
  basis_of_record: string | null;
  source_record_id: string;
};

/**
 * For an import batch: the rows that repeat a stored record exactly, as row
 * index → that record's id. A row with the stored record's own source ID is an
 * update, not a repeat.
 */
export async function findRepeatObservations(rows: ImportRow[], sourceId: number, db: Db = sql): Promise<Map<number, string>> {
  const c = { i: [] as number[], species: [] as number[], lat: [] as number[], lng: [] as number[], day: [] as string[], by: [] as string[], src: [] as string[] };
  rows.forEach((r, i) => {
    const s = { speciesId: r.species_id, latitude: r.latitude, longitude: r.longitude, observedOn: r.observed_on, recordedBy: r.recorded_by, basisOfRecord: r.basis_of_record };
    if (!comparable(s)) return;
    c.i.push(i);
    c.species.push(r.species_id!);
    c.lat.push(r.latitude);
    c.lng.push(r.longitude);
    c.day.push(r.observed_on!);
    c.by.push(r.recorded_by!);
    c.src.push(r.source_record_id);
  });
  if (!c.i.length) return new Map();
  const found = await db<{ i: number; id: string }[]>`
    SELECT t.i, o.id::text AS id
      FROM unnest(${c.i}::int[], ${c.species}::int[], ${c.lat}::float8[], ${c.lng}::float8[],
                  ${c.day}::date[], ${c.by}::text[], ${c.src}::text[]) AS t(i, species_id, lat, lng, day, by_name, src)
      CROSS JOIN LATERAL (
        SELECT o.id FROM observations o
         WHERE o.species_id = t.species_id AND o.observed_on = t.day AND o.status = 'active' AND o.duplicate_of IS NULL
           AND o.latitude = t.lat AND o.longitude = t.lng AND o.recorded_by = t.by_name
           AND NOT (o.source_id = ${sourceId} AND o.source_record_id = t.src)
         ORDER BY o.id LIMIT 1
      ) o`;
  return new Map(found.map((f) => [f.i, f.id]));
}

/** Identifies a sighting within one import file (null when it can't be compared). */
export function sightingKey(r: { scientific_name: string; latitude: number; longitude: number; observed_on: string | null; recorded_by: string | null; basis_of_record: string | null }) {
  if (!r.observed_on || !r.recorded_by?.trim() || !SIGHTINGS.includes(r.basis_of_record ?? "HUMAN_OBSERVATION")) return null;
  return [r.scientific_name.trim().toLowerCase(), r.latitude, r.longitude, r.observed_on, r.recorded_by].join("|");
}

/** A shelter or clinic with the same name within `radiusM` metres: the same place listed twice. */
export async function findDuplicateListing(
  table: "shelters" | "vet_services",
  l: { name: string; latitude: number; longitude: number; exceptId?: string | number | null },
  radiusM = 200,
  db: Db = sql,
) {
  const except = l.exceptId == null ? null : String(l.exceptId);
  const [row] = await db<{ id: string; name: string }[]>`
    SELECT id::text, name FROM ${db(table)}
     WHERE lower(trim(name)) = lower(trim(${l.name}))
       AND ST_DWithin(geom::geography, ST_SetSRID(ST_MakePoint(${l.longitude}, ${l.latitude}), 4326)::geography, ${radiusM})
       AND (${except}::text IS NULL OR id::text <> ${except}::text)
     LIMIT 1`;
  return row ?? null;
}

/**
 * The same person submitting the same rescue report again: an open report for
 * the same animal type and situation within 100 m in the last 6 hours.
 */
export async function findRepeatRescueReport(r: { reporterId: string; animalType: string; situation: string; latitude: number; longitude: number }, db: Db = sql) {
  const [row] = await db<{ reference_code: string }[]>`
    SELECT reference_code FROM rescue_reports
     WHERE reporter_id = ${r.reporterId} AND animal_type = ${r.animalType} AND situation = ${r.situation}
       AND status = ANY(${RESCUE_OPEN_STATUSES}) AND duplicate_of IS NULL
       AND created_at > now() - interval '6 hours'
       AND ST_DWithin(geom::geography, ST_SetSRID(ST_MakePoint(${r.longitude}, ${r.latitude}), 4326)::geography, 100)
     ORDER BY created_at DESC LIMIT 1`;
  return row?.reference_code ?? null;
}

/**
 * The same person posting the same pet again: an open post of the same kind and
 * animal type (and pet name, when both have one) within 500 m and 3 days.
 */
export async function findRepeatLostFoundPost(
  p: { reporterId: string; kind: string; animalType: string; petName: string | null; eventDate: string; latitude: number; longitude: number },
  db: Db = sql,
) {
  const [row] = await db<{ reference_code: string }[]>`
    SELECT reference_code FROM lost_found_reports
     WHERE reporter_id = ${p.reporterId} AND kind = ${p.kind} AND animal_type = ${p.animalType}
       AND status IN ('pending', 'active')
       AND (pet_name IS NULL OR ${p.petName}::text IS NULL OR lower(trim(pet_name)) = lower(trim(${p.petName}::text)))
       AND abs(event_date - ${p.eventDate}::date) <= 3
       AND ST_DWithin(geom::geography, ST_SetSRID(ST_MakePoint(${p.longitude}, ${p.latitude}), 4326)::geography, 500)
     ORDER BY created_at DESC LIMIT 1`;
  return row?.reference_code ?? null;
}
