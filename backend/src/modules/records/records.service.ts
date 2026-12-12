import { z } from "zod";
import { fail, parseInput, refuse, unexpected, type ActionResult } from "@pawmap/shared/action";
import { can } from "@pawmap/shared/permissions";
import { audit } from "@/lib/audit";
import { requirePermission, type SessionUser } from "@/lib/auth";
import { RECORD_VERIFICATION_LABELS } from "@pawmap/shared/constants";
import { sql, takeTurns, type Tx } from "@/config/database";
import { locateAdminArea, listProvinces } from "@/lib/geo";
import { findRepeatObservation } from "@/lib/duplicates";
import { cellSize, clearTileCache, recordsDrawnIn } from "@/lib/map-tiles";
import { readObservationFilters, recordListWhere } from "@/lib/record-filters";
import { getSettings, sensitiveGridDeg } from "@/lib/settings";
import { badRequest, forbidden, notFound } from "@/utils/http-error";
import { enumOf, latitude, longitude, optionalText } from "@pawmap/shared/validation";
import { recordIdText, recordSchema } from "./records.validation";
import { readListParams } from "@pawmap/shared/list-params";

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
  return refuse(`This sighting is already recorded as record #${id} (same species, place, date and observer).`, {
    observedOn: "Already recorded with this species, place and observer",
  });
}

type HeldRecord = { latitude: number; longitude: number; species_id: number | null; scientific_name: string; is_sensitive: boolean };

/**
 * The record as it is now, held until the transaction ends. Records of sensitive species are
 * changed only by people who may see where they are.
 */
async function holdRecord(tx: Tx, id: string, user: SessionUser) {
  const [r] = await tx<HeldRecord[]>`
    SELECT latitude, longitude, species_id, scientific_name, is_sensitive FROM observations WHERE id = ${id} FOR UPDATE`;
  if (!r) throw refuse("Record not found.");
  if (r.is_sensitive && !user.canViewSensitive) {
    throw refuse("The exact location of this species is hidden from your account, so you can't change this record.");
  }
  return r;
}

export async function createRecord(input: Record<string, unknown>): Promise<ActionResult> {
  const user = await requirePermission("records.create");
  const parsed = parseInput(recordSchema, input);
  if (!parsed.success) return parsed.result;
  const d = parsed.data;
  const species = await resolveSpecies(d.speciesId, d.scientificName);
  const scientificName = species?.scientific_name ?? d.scientificName;
  if (!scientificName) return fail("Choose a species or type its scientific name.", { scientificName: "Species is required" });
  const recordedBy = d.recordedBy ?? user.fullName;
  const basis = d.basisOfRecord ?? "HUMAN_OBSERVATION";
  // Records from people who can't verify wait for someone who can.
  const verified = can(user, "records.approve");
  try {
    const area = await locateAdminArea(d.latitude, d.longitude);
    const id = await sql.begin(async (tx) => {
      await takeTurns(tx, `record:${scientificName.toLowerCase()}:${d.observedOn}`);
      const repeat = await findRepeatObservation({
        speciesId: species?.id ?? null, latitude: d.latitude, longitude: d.longitude, observedOn: d.observedOn, recordedBy, basisOfRecord: basis,
      }, tx);
      if (repeat) throw repeatProblem(repeat);
      const [src] = await tx<{ id: number }[]>`SELECT id FROM data_sources WHERE slug = 'pawmap-community'`;
      const [row] = await tx<{ id: string }[]>`
        INSERT INTO observations (species_id, scientific_name, common_name, category_id, observed_on, latitude, longitude,
          individual_count, basis_of_record, locality, recorded_by, notes, region_code, province_code, city_code, barangay_code,
          source_id, source_record_id, license, verification_status, verified_by, verified_at, is_sensitive, created_by)
        VALUES (${species?.id ?? null}, ${scientificName}, ${d.commonName ?? species?.common_name ?? null},
          ${d.categoryId ?? species?.category_id ?? null}, ${d.observedOn}, ${d.latitude}, ${d.longitude}, ${d.individualCount},
          ${basis}, ${d.locality}, ${recordedBy}, ${d.notes},
          ${area.regionCode}, ${area.provinceCode}, ${area.cityCode}, ${area.barangayCode}, ${src.id},
          ${`pm-${Date.now().toString(36)}`}, 'Internal use', ${verified ? "verified" : "unverified"},
          ${verified ? user.id : null}, ${verified ? new Date() : null}, ${species?.is_sensitive ?? false}, ${user.id})
        RETURNING id::text`;
      if (species) await tx`SELECT refresh_species_stats()`;
      return row.id;
    });
    clearTileCache();
    await audit({ actor: user, action: "record.created", entityType: "observation", entityId: id, summary: `Added animal record #${id} (${scientificName})` });
    return {
      ok: true,
      message: verified ? `Record #${id} added.` : `Record #${id} added. Someone who verifies records will check it.`,
      redirect: `/admin/records/${id}`,
    };
  } catch (err) {
    return unexpected(err, "createRecord");
  }
}

export async function updateRecord(input: Record<string, unknown>): Promise<ActionResult> {
  const user = await requirePermission("records.edit");
  const parsed = parseInput(recordSchema.extend({ id: recordIdText }), input);
  if (!parsed.success) return parsed.result;
  const d = parsed.data;
  const species = await resolveSpecies(d.speciesId, d.scientificName);
  try {
    const { before, moved, sensitive } = await sql.begin(async (tx) => {
      const before = await holdRecord(tx, d.id, user);
      const speciesId = species?.id ?? before.species_id;
      const scientificName = species?.scientific_name ?? d.scientificName ?? before.scientific_name;
      await takeTurns(tx, `record:${scientificName.toLowerCase()}:${d.observedOn}`);
      const repeat = await findRepeatObservation({
        speciesId, latitude: d.latitude, longitude: d.longitude, observedOn: d.observedOn,
        recordedBy: d.recordedBy, basisOfRecord: d.basisOfRecord, exceptId: d.id,
      }, tx);
      if (repeat) throw repeatProblem(repeat);
      const moved = before.latitude !== d.latitude || before.longitude !== d.longitude;
      const area = moved ? await locateAdminArea(d.latitude, d.longitude, tx) : null;
      await tx`
        UPDATE observations SET
          species_id = ${speciesId}, scientific_name = ${scientificName},
          common_name = ${d.commonName}, category_id = ${d.categoryId ?? species?.category_id ?? null}, observed_on = ${d.observedOn},
          latitude = ${d.latitude}, longitude = ${d.longitude}, individual_count = ${d.individualCount},
          basis_of_record = ${d.basisOfRecord}, locality = ${d.locality}, recorded_by = ${d.recordedBy}, notes = ${d.notes},
          is_sensitive = coalesce(${species?.is_sensitive ?? null}, is_sensitive)
          ${area ? sql`, region_code = ${area.regionCode}, province_code = ${area.provinceCode}, city_code = ${area.cityCode}, barangay_code = ${area.barangayCode}` : sql``}
        WHERE id = ${d.id}`;
      await tx`SELECT refresh_species_stats()`;
      return { before, moved, sensitive: species?.is_sensitive ?? before.is_sensitive };
    });
    clearTileCache();
    await audit({
      actor: user, action: "record.updated", entityType: "observation", entityId: d.id,
      summary: `Edited animal record #${d.id}${moved ? " and moved its location" : ""}`,
      details: moved && !sensitive && !before.is_sensitive ? { from: [before.latitude, before.longitude], to: [d.latitude, d.longitude] } : undefined,
    });
    return { ok: true, message: "Record saved." };
  } catch (err) {
    return unexpected(err, "updateRecord");
  }
}

/** Moves a record's pin (map management) and recomputes its administrative areas. */
export async function moveRecord(id: string, lat: number, lng: number): Promise<ActionResult> {
  const user = await requirePermission("records.edit");
  if (!latitude.safeParse(lat).success || !longitude.safeParse(lng).success) return fail("That location is outside the Philippines.");
  const area = await locateAdminArea(lat, lng);
  const sensitive = await sql.begin(async (tx) => {
    const { is_sensitive } = await holdRecord(tx, id, user);
    await tx`
      UPDATE observations SET latitude = ${lat}, longitude = ${lng}, region_code = ${area.regionCode},
             province_code = ${area.provinceCode}, city_code = ${area.cityCode}, barangay_code = ${area.barangayCode}
       WHERE id = ${id}`;
    return is_sensitive;
  });
  clearTileCache();
  // The audit log is read by more people than may see where protected species live.
  await audit({ actor: user, action: "record.moved", entityType: "observation", entityId: id, summary: `Moved record #${id}${sensitive ? "" : ` to ${lat.toFixed(5)}, ${lng.toFixed(5)}`}` });
  return { ok: true, message: `Record #${id} moved${area.cityName ? ` to ${area.cityName}` : ""}.` };
}

export async function setRecordVerification(input: Record<string, unknown>): Promise<ActionResult> {
  const user = await requirePermission("records.approve");
  const parsed = parseInput(
    z.object({
      ids: z.preprocess((v) => (Array.isArray(v) ? v : typeof v === "string" ? v.split(",") : []), z.array(recordIdText).min(1, "Select at least one record").max(1000)),
      status: enumOf(RECORD_VERIFICATION_LABELS),
      note: optionalText(500),
    }),
    input,
  );
  if (!parsed.success) return parsed.result;
  const d = parsed.data;
  const result = await sql`
    UPDATE observations SET verification_status = ${d.status}, verification_note = coalesce(${d.note}, verification_note),
           verified_by = ${user.id}, verified_at = now()
     WHERE id = ANY(${d.ids}::bigint[])`;
  if (!result.count) return fail(d.ids.length === 1 ? "Record not found." : "None of these records exist any more.");
  clearTileCache();
  await audit({
    actor: user, action: "record.verification", entityType: "observation", entityId: d.ids.length === 1 ? d.ids[0] : null,
    summary: `Marked ${result.count} record${result.count === 1 ? "" : "s"} as ${RECORD_VERIFICATION_LABELS[d.status].toLowerCase()}`,
    details: { ids: d.ids.slice(0, 50), note: d.note },
  });
  return { ok: true, message: `${result.count.toLocaleString()} record${result.count === 1 ? "" : "s"} marked ${RECORD_VERIFICATION_LABELS[d.status].toLowerCase()}.` };
}

export async function deleteRecord(id: string): Promise<ActionResult> {
  const user = await requirePermission("records.delete");
  try {
    const row = await sql.begin(async (tx) => {
      const [row] = await tx<{ scientific_name: string; source_record_id: string | null }[]>`
        DELETE FROM observations WHERE id = ${id} RETURNING scientific_name, source_record_id`;
      if (!row) throw refuse("This record was already deleted.");
      await tx`DELETE FROM duplicate_candidates WHERE entity_type = 'observation' AND (record_a = ${id} OR record_b = ${id})`;
      await tx`SELECT refresh_species_stats()`;
      return row;
    });
    clearTileCache();
    await audit({ actor: user, action: "record.deleted", entityType: "observation", entityId: id, summary: `Deleted animal record #${id} (${row.scientific_name})`, details: { sourceRecordId: row.source_record_id } });
    return { ok: true, message: `Record #${id} deleted.`, redirect: "/admin/records" };
  } catch (err) {
    return unexpected(err, "deleteRecord");
  }
}

// --- Map popups -------------------------------------------------------------------

/** Summary of one record for map popups. Sensitive locations stay generalized. */
export async function popup(id: string, user: SessionUser | null) {
  const settings = await getSettings();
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
  return { ...row, gridKm: settings["privacy.sensitive_grid_km"] };
}

/** Exact coordinates of a record, for people moving it on the map. */
export async function position(id: string, user: SessionUser) {
  const [row] = await sql<{ latitude: number; longitude: number; is_sensitive: boolean }[]>`
    SELECT latitude, longitude, is_sensitive FROM observations WHERE id = ${id}`;
  if (!row) throw notFound();
  if (row.is_sensitive && !user.canViewSensitive) throw forbidden("The exact location of this species is hidden from your account.");
  return { latitude: row.latitude, longitude: row.longitude };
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
  const precise = params.get("precise") === "1" && Boolean(user?.canViewSensitive);
  const sensitiveGrid = sensitiveGridDeg(await getSettings());
  const cell = cellSize(z);
  return sql`
    WITH p AS (SELECT ST_Transform(ST_SetSRID(ST_MakePoint(${lng}, ${lat}), 4326), 3857) AS g),
    b AS (
      SELECT ST_MakeEnvelope(floor(ST_X(g) / ${cell}) * ${cell}, floor(ST_Y(g) / ${cell}) * ${cell},
                             (floor(ST_X(g) / ${cell}) + 1) * ${cell}, (floor(ST_Y(g) / ${cell}) + 1) * ${cell}, 3857) AS env
        FROM p
    ),
    here AS (${recordsDrawnIn(readObservationFilters(params), { precise, sensitiveGridDeg: sensitiveGrid })})
    SELECT o.id::text, coalesce(s.common_name, o.common_name, o.scientific_name) AS name, o.scientific_name,
           o.observed_on, o.is_sensitive
      FROM here o
      LEFT JOIN species s ON s.id = o.species_id
     ORDER BY o.observed_on DESC NULLS LAST, o.id DESC
     LIMIT 60`;
}

/**
 * Data for /admin/records/[id]. Someone who may not see sensitive locations gets those records
 * with the general area only, and `editable` is false for them.
 */
export async function adminRecord(id: string, user: SessionUser) {
  const exact = user.canViewSensitive;
  const grid = sensitiveGridDeg(await getSettings());
  const hidden = sql`(o.is_sensitive AND NOT ${exact})`;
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
           s.iucn_status, o.category_id, o.observed_on::text, o.coordinate_uncertainty_m,
           CASE WHEN ${hidden} THEN ST_Y(ST_SnapToGrid(o.geom, ${grid})) ELSE o.latitude END AS latitude,
           CASE WHEN ${hidden} THEN ST_X(ST_SnapToGrid(o.geom, ${grid})) ELSE o.longitude END AS longitude,
           CASE WHEN NOT ${hidden} THEN o.locality END AS locality, CASE WHEN NOT ${hidden} THEN o.notes END AS notes,
           o.individual_count, o.basis_of_record, o.recorded_by, o.verification_status, o.verification_note,
           v.full_name AS verifier, o.verified_at, o.is_sensitive, ds.name AS source_name, ds.id AS source_id, o.source_record_id,
           o.source_url, o.original_url, o.license, o.dataset_name, o.import_job_id, o.created_at, o.updated_at,
           concat_ws(', ', b.name, c.name, p.name, rg.name) AS area
      FROM observations o
      LEFT JOIN species s ON s.id = o.species_id
      JOIN data_sources ds ON ds.id = o.source_id
      LEFT JOIN users v ON v.id = o.verified_by
      LEFT JOIN barangays b ON b.code = o.barangay_code AND NOT ${hidden}
      LEFT JOIN cities c ON c.code = o.city_code AND NOT ${hidden}
      LEFT JOIN provinces p ON p.code = o.province_code LEFT JOIN regions rg ON rg.code = o.region_code
     WHERE o.id = ${id}`;
  if (!r) throw notFound();
  const [categories, dupes] = await Promise.all([
    sql<{ id: number; name: string }[]>`SELECT id, name FROM animal_categories ORDER BY sort_order`,
    sql<{ n: number }[]>`SELECT count(*)::int AS n FROM duplicate_candidates WHERE entity_type = 'observation' AND status = 'pending' AND (record_a = ${id} OR record_b = ${id})`,
  ]);
  return { r, editable: exact || !r.is_sensitive, categories, dupes };
}

/** Data for /admin/records. */
export async function adminList(sp: Record<string, string | undefined>, user: SessionUser) {
  const exact = user.canViewSensitive;
  const p = readListParams(sp, { sorts: ["id", "observed", "name"] as const, defaultSort: "id", sizes: [50, 100, 200] });
  const where = recordListWhere(new URLSearchParams(Object.entries(sp).flatMap(([k, v]) => (typeof v === "string" ? [[k, v]] : []))), exact);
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
        LEFT JOIN cities c ON c.code = o.city_code AND (${exact} OR NOT o.is_sensitive)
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
