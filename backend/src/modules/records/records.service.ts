import { z } from "zod";
import { fail, parseInput, unexpected, type ActionResult } from "@pawmap/shared/action";
import { audit } from "@/lib/audit";
import { requireRole, type SessionUser } from "@/lib/auth";
import { RECORD_VERIFICATION_LABELS } from "@pawmap/shared/constants";
import { sql } from "@/config/database";
import { locateAdminArea, listProvinces } from "@/lib/geo";
import { findRepeatObservation } from "@/lib/duplicates";
import { cellSize, clearTileCache, observationWhere, readObservationFilters } from "@/lib/map-tiles";
import { getSettings } from "@/lib/settings";
import { badRequest, notFound } from "@/utils/http-error";
import { enumOf, latitude, longitude, optionalText } from "@pawmap/shared/validation";
import { recordSchema } from "./records.validation";
import { likePattern, readListParams } from "@pawmap/shared/list-params";

async function resolveSpecies(speciesId: number | undefined, name: string | null) {
  if (speciesId) {
    const [s] = await sql<{ id: number; scientific_name: string; common_name: string | null; category_id: number | null; is_sensitive: boolean }[]>`
      SELECT id, scientific_name, common_name, category_id, is_sensitive FROM species WHERE id = ${speciesId}`;
    return s ?? null;
  }
  if (name) {
    const [s] = await sql<{ id: number; scientific_name: string; common_name: string | null; category_id: number | null; is_sensitive: boolean }[]>`
      SELECT id, scientific_name, common_name, category_id, is_sensitive FROM species WHERE lower(scientific_name) = lower(${name})`;
    return s ?? null;
  }
  return null;
}

/** The same sighting is already stored: say which record, instead of saving it twice. */
function repeatProblem(id: string) {
  return fail(`This sighting is already recorded as record #${id} (same species, place, date and observer).`, {
    observedOn: "Already recorded with this species, place and observer",
  });
}

export async function createRecord(input: Record<string, unknown>): Promise<ActionResult> {
  const admin = await requireRole("admin");
  const parsed = parseInput(recordSchema, input);
  if (!parsed.success) return parsed.result;
  const d = parsed.data;
  const species = await resolveSpecies(d.speciesId, d.scientificName);
  const scientificName = species?.scientific_name ?? d.scientificName;
  if (!scientificName) return fail("Choose a species or type its scientific name.", { scientificName: "Species is required" });
  const repeat = await findRepeatObservation({
    speciesId: species?.id ?? null, latitude: d.latitude, longitude: d.longitude, observedOn: d.observedOn,
    recordedBy: d.recordedBy ?? admin.fullName, basisOfRecord: d.basisOfRecord ?? "HUMAN_OBSERVATION",
  });
  if (repeat) return repeatProblem(repeat);
  try {
    const area = await locateAdminArea(d.latitude, d.longitude);
    const [src] = await sql<{ id: number }[]>`SELECT id FROM data_sources WHERE slug = 'pawmap-community'`;
    const [row] = await sql<{ id: string }[]>`
      INSERT INTO observations (species_id, scientific_name, common_name, category_id, observed_on, latitude, longitude,
        individual_count, basis_of_record, locality, recorded_by, notes, region_code, province_code, city_code, barangay_code,
        source_id, source_record_id, license, verification_status, verified_by, verified_at, is_sensitive, created_by)
      VALUES (${species?.id ?? null}, ${scientificName}, ${d.commonName ?? species?.common_name ?? null},
        ${d.categoryId ?? species?.category_id ?? null}, ${d.observedOn}, ${d.latitude}, ${d.longitude}, ${d.individualCount},
        ${d.basisOfRecord ?? "HUMAN_OBSERVATION"}, ${d.locality}, ${d.recordedBy ?? admin.fullName}, ${d.notes},
        ${area.regionCode}, ${area.provinceCode}, ${area.cityCode}, ${area.barangayCode}, ${src.id},
        ${`pm-${Date.now().toString(36)}`}, 'Internal use', 'verified', ${admin.id}, now(), ${species?.is_sensitive ?? false}, ${admin.id})
      RETURNING id::text`;
    if (species) await sql`SELECT refresh_species_stats()`;
    clearTileCache();
    await audit({ actor: admin, action: "record.created", entityType: "observation", entityId: row.id, summary: `Added animal record #${row.id} (${scientificName})` });
    return { ok: true, message: `Record #${row.id} added.`, redirect: `/admin/records/${row.id}` };
  } catch (err) {
    return unexpected(err, "createRecord");
  }
}

export async function updateRecord(input: Record<string, unknown>): Promise<ActionResult> {
  const admin = await requireRole("admin");
  const parsed = parseInput(recordSchema.extend({ id: z.string().regex(/^\d+$/) }), input);
  if (!parsed.success) return parsed.result;
  const d = parsed.data;
  const [before] = await sql<{ latitude: number; longitude: number; species_id: number | null; scientific_name: string }[]>`
    SELECT latitude, longitude, species_id, scientific_name FROM observations WHERE id = ${d.id}`;
  if (!before) return fail("Record not found.");
  const species = await resolveSpecies(d.speciesId, d.scientificName);
  const repeat = await findRepeatObservation({
    speciesId: species?.id ?? before.species_id, latitude: d.latitude, longitude: d.longitude, observedOn: d.observedOn,
    recordedBy: d.recordedBy, basisOfRecord: d.basisOfRecord, exceptId: d.id,
  });
  if (repeat) return repeatProblem(repeat);
  try {
    const moved = before.latitude !== d.latitude || before.longitude !== d.longitude;
    const area = moved ? await locateAdminArea(d.latitude, d.longitude) : null;
    await sql`
      UPDATE observations SET
        species_id = ${species?.id ?? before.species_id}, scientific_name = ${species?.scientific_name ?? d.scientificName ?? before.scientific_name},
        common_name = ${d.commonName}, category_id = ${d.categoryId ?? species?.category_id ?? null}, observed_on = ${d.observedOn},
        latitude = ${d.latitude}, longitude = ${d.longitude}, individual_count = ${d.individualCount},
        basis_of_record = ${d.basisOfRecord}, locality = ${d.locality}, recorded_by = ${d.recordedBy}, notes = ${d.notes},
        is_sensitive = coalesce(${species?.is_sensitive ?? null}, is_sensitive)
        ${area ? sql`, region_code = ${area.regionCode}, province_code = ${area.provinceCode}, city_code = ${area.cityCode}, barangay_code = ${area.barangayCode}` : sql``}
      WHERE id = ${d.id}`;
    await sql`SELECT refresh_species_stats()`;
    clearTileCache();
    await audit({
      actor: admin, action: "record.updated", entityType: "observation", entityId: d.id,
      summary: `Edited animal record #${d.id}${moved ? " and moved its location" : ""}`,
      details: moved ? { from: [before.latitude, before.longitude], to: [d.latitude, d.longitude] } : undefined,
    });
    return { ok: true, message: "Record saved." };
  } catch (err) {
    return unexpected(err, "updateRecord");
  }
}

/** Moves a record's pin (map management) and recomputes its administrative areas. */
export async function moveRecord(id: string, lat: number, lng: number): Promise<ActionResult> {
  const admin = await requireRole("admin");
  const parsedLat = latitude.safeParse(lat);
  const parsedLng = longitude.safeParse(lng);
  if (!parsedLat.success || !parsedLng.success) return fail("That location is outside the Philippines.");
  const area = await locateAdminArea(lat, lng);
  const [row] = await sql<{ id: string }[]>`
    UPDATE observations SET latitude = ${lat}, longitude = ${lng}, region_code = ${area.regionCode},
           province_code = ${area.provinceCode}, city_code = ${area.cityCode}, barangay_code = ${area.barangayCode}
     WHERE id = ${id} RETURNING id::text`;
  if (!row) return fail("Record not found.");
  clearTileCache();
  await audit({ actor: admin, action: "record.moved", entityType: "observation", entityId: id, summary: `Moved record #${id} to ${lat.toFixed(5)}, ${lng.toFixed(5)}` });
  return { ok: true, message: `Record #${id} moved${area.cityName ? ` to ${area.cityName}` : ""}.` };
}

export async function setRecordVerification(input: Record<string, unknown>): Promise<ActionResult> {
  const admin = await requireRole("admin");
  const parsed = parseInput(
    z.object({
      ids: z.preprocess((v) => (Array.isArray(v) ? v : typeof v === "string" ? v.split(",") : []), z.array(z.string().regex(/^\d+$/)).min(1, "Select at least one record").max(1000)),
      status: enumOf(RECORD_VERIFICATION_LABELS),
      note: optionalText(500),
    }),
    input,
  );
  if (!parsed.success) return parsed.result;
  const d = parsed.data;
  const result = await sql`
    UPDATE observations SET verification_status = ${d.status}, verification_note = coalesce(${d.note}, verification_note),
           verified_by = ${admin.id}, verified_at = now()
     WHERE id = ANY(${d.ids}::bigint[])`;
  if (d.status === "rejected") clearTileCache();
  await audit({
    actor: admin, action: "record.verification", entityType: "observation", entityId: d.ids.length === 1 ? d.ids[0] : null,
    summary: `Marked ${result.count} record${result.count === 1 ? "" : "s"} as ${RECORD_VERIFICATION_LABELS[d.status].toLowerCase()}`,
    details: { ids: d.ids.slice(0, 50), note: d.note },
  });
  return { ok: true, message: `${result.count.toLocaleString()} record${result.count === 1 ? "" : "s"} marked ${RECORD_VERIFICATION_LABELS[d.status].toLowerCase()}.` };
}

export async function deleteRecord(id: string): Promise<ActionResult> {
  const admin = await requireRole("admin");
  try {
    const [row] = await sql<{ scientific_name: string; source_record_id: string | null }[]>`
      DELETE FROM observations WHERE id = ${id} RETURNING scientific_name, source_record_id`;
    if (!row) return fail("Record not found.");
    await sql`DELETE FROM duplicate_candidates WHERE entity_type = 'observation' AND (record_a = ${id} OR record_b = ${id})`;
    await sql`SELECT refresh_species_stats()`;
    clearTileCache();
    await audit({ actor: admin, action: "record.deleted", entityType: "observation", entityId: id, summary: `Deleted animal record #${id} (${row.scientific_name})`, details: { sourceRecordId: row.source_record_id } });
    return { ok: true, message: `Record #${id} deleted.`, redirect: "/admin/records" };
  } catch (err) {
    return unexpected(err, "deleteRecord");
  }
}

// --- Map popups -------------------------------------------------------------------

/** Summary of one record for map popups. Sensitive locations stay generalized. */
export async function popup(id: string, user: SessionUser | null) {
  const settings = await getSettings();
  const grid = Math.max(0.01, settings["privacy.sensitive_grid_km"] / 111);
  const exact = Boolean(user?.canViewSensitive);
  const [row] = await sql`
    SELECT o.id::text, o.scientific_name, coalesce(s.common_name, o.common_name) AS common_name, s.slug,
           s.iucn_status, s.image_url, o.observed_on, o.basis_of_record, o.is_sensitive, o.verification_status,
           o.individual_count, ds.name AS source_name, o.license, o.source_url, o.recorded_by,
           cat.name AS category, concat_ws(', ', b.name, c.name, p.name) AS place,
           CASE WHEN o.is_sensitive AND NOT ${exact} THEN NULL ELSE o.locality END AS locality
      FROM observations o
      LEFT JOIN species s ON s.id = o.species_id
      LEFT JOIN animal_categories cat ON cat.id = o.category_id
      LEFT JOIN data_sources ds ON ds.id = o.source_id
      LEFT JOIN provinces p ON p.code = o.province_code
      LEFT JOIN cities c ON c.code = o.city_code AND NOT (o.is_sensitive AND NOT ${exact})
      LEFT JOIN barangays b ON b.code = o.barangay_code AND NOT o.is_sensitive
     WHERE o.id = ${id} AND o.status = 'active'`;
  if (!row) throw notFound("Record not found");
  return { ...row, gridKm: settings["privacy.sensitive_grid_km"], grid };
}

/** Exact coordinates of a record, for admins moving it. */
export async function position(id: string) {
  const [row] = await sql`SELECT latitude, longitude FROM observations WHERE id = ${id}`;
  if (!row) throw notFound();
  return row;
}

/**
 * The records inside one map cluster cell (when a cluster can't be split
 * further, e.g. many records at one birding hotspot), with the same filters
 * and location generalisation as the tiles.
 */
export async function recordsAt(params: URLSearchParams, user: SessionUser | null) {
  const lng = Number(params.get("lng"));
  const lat = Number(params.get("lat"));
  const z = Math.min(16, Math.max(4, Math.floor(Number(params.get("z")))));
  if (!Number.isFinite(lng) || !Number.isFinite(lat) || !Number.isFinite(z)) throw badRequest("Invalid position");
  const where = observationWhere(readObservationFilters(params));
  const precise = params.get("precise") === "1" && Boolean(user?.canViewSensitive);
  const settings = await getSettings();
  const grid = Math.max(0.01, settings["privacy.sensitive_grid_km"] / 111);
  const cell = cellSize(z);
  return sql`
    WITH p AS (SELECT ST_Transform(ST_SetSRID(ST_MakePoint(${lng}, ${lat}), 4326), 3857) AS g),
    box AS (
      SELECT ST_MakeEnvelope(floor(ST_X(g) / ${cell}) * ${cell}, floor(ST_Y(g) / ${cell}) * ${cell},
                             (floor(ST_X(g) / ${cell}) + 1) * ${cell}, (floor(ST_Y(g) / ${cell}) + 1) * ${cell}, 3857) AS env
        FROM p
    )
    SELECT o.id::text, coalesce(s.common_name, o.common_name, o.scientific_name) AS name, o.scientific_name,
           o.observed_on, o.is_sensitive
      FROM observations o
      LEFT JOIN species s ON s.id = o.species_id, box
     WHERE o.status = 'active'
       AND (
         (${precise} AND o.geom_3857 && box.env)
         OR (NOT ${precise} AND NOT o.is_sensitive AND o.geom_3857 && box.env)
         OR (NOT ${precise} AND o.is_sensitive AND ST_Transform(ST_SnapToGrid(o.geom, ${grid}), 3857) && box.env)
       )
       ${where}
     ORDER BY o.observed_on DESC NULLS LAST
     LIMIT 60`;
}

/** Data for /admin/records/[id]. */
export async function adminRecord(id: number) {
  const [r] = await sql<{
    id: string; species_id: number | null; scientific_name: string; common_name: string | null; species_common: string | null;
    species_slug: string | null; iucn_status: string | null; category_id: number | null; observed_on: string | null; latitude: number;
    longitude: number; coordinate_uncertainty_m: number | null; individual_count: number | null; basis_of_record: string | null;
    locality: string | null; recorded_by: string | null; notes: string | null; verification_status: string; verification_note: string | null;
    verifier: string | null; verified_at: Date | null; is_sensitive: boolean; source_name: string; source_id: number;
    source_record_id: string | null; source_url: string | null; original_url: string | null; license: string | null;
    dataset_name: string | null; import_job_id: number | null; created_at: Date; updated_at: Date; area: string | null;
  }[]>`
    SELECT o.id::text, o.species_id, o.scientific_name, o.common_name, s.common_name AS species_common, s.slug AS species_slug,
           s.iucn_status, o.category_id, o.observed_on::text, o.latitude, o.longitude, o.coordinate_uncertainty_m,
           o.individual_count, o.basis_of_record, o.locality, o.recorded_by, o.notes, o.verification_status, o.verification_note,
           v.full_name AS verifier, o.verified_at, o.is_sensitive, ds.name AS source_name, ds.id AS source_id, o.source_record_id,
           o.source_url, o.original_url, o.license, o.dataset_name, o.import_job_id, o.created_at, o.updated_at,
           concat_ws(', ', b.name, c.name, p.name, rg.name) AS area
      FROM observations o
      LEFT JOIN species s ON s.id = o.species_id
      JOIN data_sources ds ON ds.id = o.source_id
      LEFT JOIN users v ON v.id = o.verified_by
      LEFT JOIN barangays b ON b.code = o.barangay_code LEFT JOIN cities c ON c.code = o.city_code
      LEFT JOIN provinces p ON p.code = o.province_code LEFT JOIN regions rg ON rg.code = o.region_code
     WHERE o.id = ${id}`;
  if (!r) throw notFound();
  const [categories, dupes] = await Promise.all([
    sql<{ id: number; name: string }[]>`SELECT id, name FROM animal_categories ORDER BY sort_order`,
    sql<{ n: number }[]>`SELECT count(*)::int AS n FROM duplicate_candidates WHERE entity_type = 'observation' AND status = 'pending' AND (record_a = ${id} OR record_b = ${id})`,
  ]);
  return { r, categories, dupes };
}

/** Data for /admin/records. */
export async function adminList(sp: Record<string, string | undefined>) {
  const p = readListParams(sp, { sorts: ["id", "observed", "name"] as const, defaultSort: "id", sizes: [50, 100, 200] });
  const qs = new URLSearchParams(Object.entries(sp).flatMap(([k, v]) => (typeof v === "string" ? [[k, v]] : [])));
  const filters = readObservationFilters(qs);
  const sensitive = p.get("sensitive");
  const pattern = p.q ? likePattern(p.q) : null;
  const where = sql`
    o.status = 'active' ${observationWhere(filters)}
    ${sensitive === "1" ? sql`AND o.is_sensitive` : sql``}
    ${pattern ? (/^\d+$/.test(p.q!) ? sql`AND (o.id = ${p.q} OR o.source_record_id = ${p.q})` : sql`AND (o.scientific_name ILIKE ${pattern} OR o.common_name ILIKE ${pattern} OR o.locality ILIKE ${pattern})`) : sql``}`;
  const dir = p.dir === "asc" ? sql`ASC` : sql`DESC`;
  const order = p.sort === "observed" ? sql`o.observed_on ${dir} NULLS LAST, o.id DESC` : p.sort === "name" ? sql`o.scientific_name ${dir}, o.id DESC` : sql`o.id ${dir}`;

  const [rows, [{ total }], categories, sources, provinces] = await Promise.all([
    sql<{ id: string; scientific_name: string; common_name: string | null; category: string | null; observed_on: string | null; place: string | null; source: string; verification_status: string; is_sensitive: boolean; basis_of_record: string | null }[]>`
      SELECT o.id::text, o.scientific_name, coalesce(s.common_name, o.common_name) AS common_name, cat.name AS category,
             o.observed_on::text, concat_ws(', ', c.name, pr.name) AS place, ds.name AS source, o.verification_status,
             o.is_sensitive, o.basis_of_record
        FROM observations o
        LEFT JOIN species s ON s.id = o.species_id
        LEFT JOIN animal_categories cat ON cat.id = o.category_id
        LEFT JOIN cities c ON c.code = o.city_code
        LEFT JOIN provinces pr ON pr.code = o.province_code
        JOIN data_sources ds ON ds.id = o.source_id
       WHERE ${where}
       ORDER BY ${order}
       LIMIT ${p.size} OFFSET ${p.offset}`,
    sql<{ total: number }[]>`SELECT count(*)::int AS total FROM observations o WHERE ${where}`,
    sql<{ id: number; name: string }[]>`SELECT id, name FROM animal_categories ORDER BY sort_order`,
    sql<{ id: number; name: string }[]>`SELECT id, name FROM data_sources WHERE id IN (SELECT DISTINCT source_id FROM observations) ORDER BY name`,
    listProvinces(),
  ]);
  return { rows, total, categories, sources, provinces };
}
