import { createHash, randomBytes } from "node:crypto";
import fs from "node:fs";
import { parse } from "csv-parse";
import { sql } from "@/config/database";
import { audit } from "@/lib/audit";
import { detectObservationDuplicates, findRepeatObservations, sightingKey } from "@/lib/duplicates";
import { notify } from "@/lib/notify";
import { getSettings } from "@/lib/settings";
import { storage } from "@/lib/storage";
import { slugify } from "@pawmap/shared/text";
import { PH_BOUNDS } from "@pawmap/shared/constants";
import { autoMapColumns, missingRequired, type ColumnMapping, type ImportFieldKey } from "@pawmap/shared/import-fields";

const BATCH_SIZE = 1000;
const MAX_STORED_ERRORS = 5000;
const IUCN_CODES = new Set(["NE", "DD", "LC", "NT", "VU", "EN", "CR", "EW", "EX"]);
const IUCN_BY_NAME: Record<string, string> = {
  "least concern": "LC", "near threatened": "NT", vulnerable: "VU", endangered: "EN",
  "critically endangered": "CR", "data deficient": "DD", "not evaluated": "NE",
  "extinct in the wild": "EW", extinct: "EX",
};

export type ProgressFn = (fraction: number, message?: string) => Promise<void>;

type RawRecord = Record<string, string>;
type RowError = { row_number: number; field: string | null; code: string; message: string; raw: RawRecord | null };

type Prepared = {
  rowNumber: number;
  source_record_id: string;
  scientific_name: string;
  common_name: string | null;
  category: string | null;
  taxon_key: number | null;
  taxon_rank: string | null;
  kingdom: string | null;
  phylum: string | null;
  class: string | null;
  order: string | null;
  family: string | null;
  genus: string | null;
  iucn_status: string | null;
  latitude: number;
  longitude: number;
  observed_on: string | null;
  coordinate_uncertainty_m: number | null;
  individual_count: number | null;
  basis_of_record: string | null;
  locality: string | null;
  recorded_by: string | null;
  license: string | null;
  dataset_name: string | null;
  source_url: string | null;
  original_url: string | null;
  media_url: string | null;
  media_license: string | null;
  media_creator: string | null;
};

type SpeciesRef = { id: number; category_id: number | null; is_sensitive: boolean; enriched: boolean };

type JobRow = {
  id: number;
  source_id: number;
  file_key: string;
  file_name: string;
  file_format: "csv" | "geojson";
  mode: "insert" | "upsert";
  dry_run: boolean;
  column_mapping: ColumnMapping | null;
  created_by: string | null;
  record_url_template: string | null;
  source_license: string | null;
  source_name: string;
};

// ---------------------------------------------------------------------------
// Row validation
// ---------------------------------------------------------------------------

function clean(v: string | undefined) {
  const s = v?.trim();
  return s ? s : null;
}

function parseDate(input: string): string | "invalid" {
  const s = input.trim().split("/")[0].trim(); // ISO ranges "2019-05-01/2019-05-03" keep the start
  let y: number, m: number, d: number;
  let match = s.match(/^(\d{4})-(\d{1,2})-(\d{1,2})(?:[T\s].*)?$/);
  if (match) [y, m, d] = [Number(match[1]), Number(match[2]), Number(match[3])];
  else if ((match = input.trim().match(/^(\d{4})\/(\d{1,2})\/(\d{1,2})$/)))
    [y, m, d] = [Number(match[1]), Number(match[2]), Number(match[3])];
  else if ((match = input.trim().match(/^(\d{1,2})\/(\d{1,2})\/(\d{4})$/)))
    [m, d, y] = [Number(match[1]), Number(match[2]), Number(match[3])]; // MM/DD/YYYY, common in PH
  else if ((match = s.match(/^(\d{4})-(\d{1,2})$/))) [y, m, d] = [Number(match[1]), Number(match[2]), 1];
  else if ((match = s.match(/^(\d{4})$/))) [y, m, d] = [Number(match[1]), 1, 1];
  else return "invalid";
  const date = new Date(Date.UTC(y, m - 1, d));
  if (date.getUTCFullYear() !== y || date.getUTCMonth() !== m - 1 || date.getUTCDate() !== d) return "invalid";
  if (y < 1700 || date.getTime() > Date.now() + 86_400_000) return "invalid";
  return `${y}-${String(m).padStart(2, "0")}-${String(d).padStart(2, "0")}`;
}

function parseNumber(v: string | null): number | null | "invalid" {
  if (v === null) return null;
  const n = Number(v.replace(/,/g, ""));
  return Number.isFinite(n) ? n : "invalid";
}

const SPECIES_RANKS = new Set(["SPECIES", "SUBSPECIES", "VARIETY", "FORM"]);

/** Rank from the file, or inferred from the name (two words = species). */
function rankOf(r: { taxon_rank: string | null; scientific_name: string }) {
  const given = r.taxon_rank?.toUpperCase().trim();
  if (given && given !== "UNRANKED") return given;
  return /^[A-Z][a-z-]+ [a-z-]+/.test(r.scientific_name) ? "SPECIES" : "UNRANKED";
}

const speciesLevel = (rank: string) => SPECIES_RANKS.has(rank);

function normalizeIucn(v: string | null) {
  if (!v) return null;
  const upper = v.toUpperCase();
  if (IUCN_CODES.has(upper)) return upper;
  return IUCN_BY_NAME[v.toLowerCase()] ?? null;
}

function prepareRow(
  raw: RawRecord,
  mapping: ColumnMapping,
  rowNumber: number,
): { row?: Prepared; errors: RowError[] } {
  const get = (key: ImportFieldKey) => {
    const col = mapping[key];
    return col ? clean(raw[col]) : null;
  };
  const errors: RowError[] = [];
  const fail = (field: string | null, code: string, message: string) =>
    errors.push({ row_number: rowNumber, field, code, message, raw });

  const name = get("scientific_name");
  if (!name) fail("scientific_name", "missing_field", "Scientific name is empty");

  const latRaw = get("latitude");
  const lngRaw = get("longitude");
  let lat = NaN;
  let lng = NaN;
  if (!latRaw || !lngRaw) {
    fail(!latRaw ? "latitude" : "longitude", "missing_field", "Latitude and longitude are both required");
  } else {
    lat = Number(latRaw);
    lng = Number(lngRaw);
    if (!Number.isFinite(lat) || !Number.isFinite(lng)) {
      fail("latitude", "invalid_number", `Coordinates are not numbers ("${latRaw}", "${lngRaw}")`);
    } else if (Math.abs(lat) > 90 || Math.abs(lng) > 180 || (lat === 0 && lng === 0)) {
      fail("latitude", "invalid_coordinates", `Coordinates ${lat}, ${lng} are not valid`);
    } else if (
      lat < PH_BOUNDS.minLat || lat > PH_BOUNDS.maxLat || lng < PH_BOUNDS.minLng || lng > PH_BOUNDS.maxLng
    ) {
      const swapped = lng >= PH_BOUNDS.minLat && lng <= PH_BOUNDS.maxLat && lat >= PH_BOUNDS.minLng && lat <= PH_BOUNDS.maxLng;
      fail("latitude", "out_of_bounds",
        swapped
          ? `Coordinates ${lat}, ${lng} look swapped (longitude in the latitude column)`
          : `Coordinates ${lat}, ${lng} fall outside the Philippines`);
    }
  }

  let observed: string | null = null;
  const dateRaw = get("observed_on");
  if (dateRaw) {
    const parsed = parseDate(dateRaw);
    if (parsed === "invalid") fail("observed_on", "invalid_date", `"${dateRaw}" is not a valid past date`);
    else observed = parsed;
  }

  const uncertainty = parseNumber(get("coordinate_uncertainty_m"));
  if (uncertainty === "invalid") fail("coordinate_uncertainty_m", "invalid_number", "Coordinate uncertainty is not a number");
  const count = parseNumber(get("individual_count"));
  if (count === "invalid" || (typeof count === "number" && (count < 0 || !Number.isInteger(count)))) {
    fail("individual_count", "invalid_number", "Individual count must be a whole number");
  }
  const taxonKey = parseNumber(get("taxon_key"));

  if (errors.length) return { errors };

  const providedId = get("source_record_id");
  const sourceRecordId =
    providedId ??
    `h:${createHash("sha1").update(`${name}|${lat.toFixed(6)}|${lng.toFixed(6)}|${observed ?? ""}`).digest("hex").slice(0, 24)}`;

  return {
    errors,
    row: {
      rowNumber,
      source_record_id: sourceRecordId,
      scientific_name: name!.slice(0, 200),
      common_name: get("common_name")?.slice(0, 200) ?? null,
      category: get("category"),
      taxon_key: typeof taxonKey === "number" ? Math.trunc(taxonKey) : null,
      taxon_rank: get("taxon_rank"),
      kingdom: get("kingdom"),
      phylum: get("phylum"),
      class: get("class"),
      order: get("order"),
      family: get("family"),
      genus: get("genus"),
      iucn_status: normalizeIucn(get("iucn_status")),
      latitude: lat,
      longitude: lng,
      observed_on: observed,
      coordinate_uncertainty_m: typeof uncertainty === "number" ? uncertainty : null,
      individual_count: typeof count === "number" ? count : null,
      basis_of_record: get("basis_of_record")?.toUpperCase().replace(/\s+/g, "_") ?? null,
      locality: get("locality")?.slice(0, 500) ?? null,
      recorded_by: get("recorded_by")?.slice(0, 200) ?? null,
      license: get("license"),
      dataset_name: get("dataset_name")?.slice(0, 300) ?? null,
      source_url: get("source_url"),
      original_url: get("original_url"),
      media_url: get("media_url"),
      media_license: get("media_license"),
      media_creator: get("media_creator")?.slice(0, 200) ?? null,
    },
  };
}

// ---------------------------------------------------------------------------
// Readers
// ---------------------------------------------------------------------------

async function countLines(file: string) {
  let lines = 0;
  for await (const chunk of fs.createReadStream(file)) {
    for (const byte of chunk as Buffer) if (byte === 10) lines++;
  }
  return Math.max(lines - 1, 1);
}

async function* readRecords(job: JobRow, onHeaders: (h: string[]) => void): AsyncGenerator<RawRecord> {
  const file = storage.localPath(job.file_key);
  if (job.file_format === "geojson") {
    const data = JSON.parse(await fs.promises.readFile(file, "utf8"));
    const features: { geometry?: { type: string; coordinates: number[] }; properties?: Record<string, unknown> }[] =
      data?.type === "FeatureCollection" ? data.features : [];
    const headers = new Set<string>(["latitude", "longitude"]);
    for (const f of features.slice(0, 200)) for (const k of Object.keys(f.properties ?? {})) headers.add(k);
    onHeaders([...headers]);
    for (const f of features) {
      const rec: RawRecord = {};
      for (const [k, v] of Object.entries(f.properties ?? {})) rec[k] = v === null || v === undefined ? "" : String(v);
      if (f.geometry?.type === "Point") {
        rec.latitude = String(f.geometry.coordinates[1]);
        rec.longitude = String(f.geometry.coordinates[0]);
      } else {
        rec.latitude = "";
        rec.longitude = "";
      }
      yield rec;
    }
    return;
  }
  const parser = fs.createReadStream(file).pipe(
    parse({
      bom: true,
      columns: (header: string[]) => {
        onHeaders(header);
        return header;
      },
      skip_empty_lines: true,
      relax_column_count: true,
      relax_quotes: true,
    }),
  );
  for await (const rec of parser) yield rec as RawRecord;
}

// ---------------------------------------------------------------------------
// Import
// ---------------------------------------------------------------------------

export async function runObservationImport(importJobId: number, progress: ProgressFn) {
  const [job] = await sql<JobRow[]>`
    SELECT ij.id, ij.source_id, ij.file_key, ij.file_name, ij.file_format, ij.mode, ij.dry_run,
           ij.column_mapping, ij.created_by, ds.record_url_template, ds.license AS source_license,
           ds.name AS source_name
      FROM import_jobs ij JOIN data_sources ds ON ds.id = ij.source_id
     WHERE ij.id = ${importJobId}`;
  if (!job) throw new Error(`Import job ${importJobId} not found`);

  await sql`UPDATE import_jobs SET status = 'running', started_at = now(), error_message = NULL WHERE id = ${job.id}`;

  const settings = await getSettings();
  const filePath = storage.localPath(job.file_key);
  const estimatedTotal = job.file_format === "csv" ? await countLines(filePath) : null;

  const categories = await sql<{ id: number; slug: string; name: string; taxon_groups: string[] }[]>`
    SELECT id, slug, name, taxon_groups FROM animal_categories WHERE is_active ORDER BY sort_order`;
  const byGroup = new Map<string, number>();
  const byLabel = new Map<string, number>();
  for (const c of categories) {
    byLabel.set(c.slug.toLowerCase(), c.id);
    byLabel.set(c.name.toLowerCase(), c.id);
    for (const g of c.taxon_groups) byGroup.set(g.toLowerCase(), c.id);
  }
  const fallbackCategory = byLabel.get("other-animals") ?? null;
  const categoryFor = (r: Prepared) => {
    if (r.category) {
      const hit = byLabel.get(r.category.toLowerCase());
      if (hit) return hit;
    }
    for (const g of [r.class, r.order, r.phylum, r.family]) {
      const hit = g ? byGroup.get(g.toLowerCase()) : undefined;
      if (hit) return hit;
    }
    return fallbackCategory;
  };

  const speciesCache = new Map<string, SpeciesRef>();
  const keyOf = (r: Prepared) => (r.taxon_key ? `k:${r.taxon_key}` : `n:${r.scientific_name.toLowerCase()}`);

  async function resolveSpecies(batch: Prepared[]) {
    const missing = new Map<string, Prepared>();
    for (const r of batch) if (!speciesCache.has(keyOf(r))) missing.set(keyOf(r), r);
    if (missing.size === 0) return;
    const rows = [...missing.values()];
    const keys = rows.map((r) => r.taxon_key).filter((k): k is number => k !== null);
    const names = rows.map((r) => r.scientific_name.toLowerCase());
    const found = await sql<
      { id: number; gbif_key: string | null; lname: string; category_id: number | null; is_sensitive: boolean; has_image: boolean; has_iucn: boolean; has_common: boolean }[]
    >`
      SELECT id, gbif_key::text, lower(scientific_name) AS lname, category_id, is_sensitive,
             image_url IS NOT NULL AS has_image, iucn_status IS NOT NULL AS has_iucn,
             common_name IS NOT NULL AS has_common
        FROM species
       WHERE gbif_key = ANY(${keys}::bigint[]) OR lower(scientific_name) = ANY(${names}::text[])`;
    const foundByKey = new Map(found.filter((f) => f.gbif_key).map((f) => [f.gbif_key!, f]));
    const foundByName = new Map(found.map((f) => [f.lname, f]));

    for (const [key, r] of missing) {
      const hit = (r.taxon_key && foundByKey.get(String(r.taxon_key))) || foundByName.get(r.scientific_name.toLowerCase());
      if (hit) {
        speciesCache.set(key, {
          id: hit.id, category_id: hit.category_id, is_sensitive: hit.is_sensitive,
          enriched: hit.has_image && hit.has_iucn && hit.has_common,
        });
        continue;
      }
      if (job.dry_run) {
        speciesCache.set(key, { id: 0, category_id: categoryFor(r), is_sensitive: false, enriched: true });
        continue;
      }
      let slug = slugify(r.scientific_name) || "species";
      const [taken] = await sql`SELECT 1 FROM species WHERE slug = ${slug}`;
      if (taken) slug = `${slug}-${r.taxon_key ?? randomBytes(3).toString("hex")}`;
      const sensitive = r.iucn_status === "CR" || r.iucn_status === "EN";
      const rank = rankOf(r);
      const [created] = await sql<{ id: number; category_id: number | null; is_sensitive: boolean }[]>`
        INSERT INTO species (gbif_key, scientific_name, slug, common_name, rank, category_id, kingdom, phylum,
                             class_name, order_name, family, genus, iucn_status, is_sensitive,
                             image_url, image_credit, image_license, image_source)
        VALUES (${r.taxon_key}, ${r.scientific_name}, ${slug}, ${speciesLevel(rank) ? r.common_name : null}, ${rank},
                ${categoryFor(r)}, ${r.kingdom}, ${r.phylum}, ${r.class}, ${r.order}, ${r.family}, ${r.genus},
                ${r.iucn_status}, ${sensitive},
                ${r.media_url}, ${r.media_url ? r.media_creator : null}, ${r.media_url ? r.media_license : null},
                ${r.media_url ? (r.original_url ?? r.source_url) : null})
        ON CONFLICT (gbif_key) DO UPDATE SET updated_at = now()
        RETURNING id, category_id, is_sensitive`;
      speciesCache.set(key, {
        id: created.id, category_id: created.category_id, is_sensitive: created.is_sensitive,
        enriched: Boolean(r.media_url && r.iucn_status && (r.common_name || !speciesLevel(rank))),
      });
    }
  }

  /** Fills in species photo / IUCN / common name from rows when the species lacks them. */
  async function enrichSpecies(batch: Prepared[]) {
    if (job.dry_run) return;
    for (const r of batch) {
      const ref = speciesCache.get(keyOf(r));
      // A genus-level row's vernacular name usually names one species, not the genus.
      const commonName = speciesLevel(rankOf(r)) ? r.common_name : null;
      if (!ref || ref.enriched || !(r.media_url || r.iucn_status || commonName)) continue;
      const becomesSensitive = r.iucn_status === "CR" || r.iucn_status === "EN";
      await sql`
        UPDATE species SET
          image_url = coalesce(image_url, ${r.media_url}),
          image_credit = CASE WHEN image_url IS NULL THEN ${r.media_creator} ELSE image_credit END,
          image_license = CASE WHEN image_url IS NULL THEN ${r.media_license} ELSE image_license END,
          image_source = CASE WHEN image_url IS NULL THEN ${r.original_url ?? r.source_url} ELSE image_source END,
          is_sensitive = is_sensitive OR (iucn_status IS NULL AND ${becomesSensitive}),
          iucn_status = coalesce(iucn_status, ${r.iucn_status}),
          common_name = coalesce(common_name, ${commonName})
        WHERE id = ${ref.id}`;
      ref.enriched = true;
    }
  }

  const counters = { processed: 0, inserted: 0, updated: 0, skipped: 0, errors: 0, duplicates: 0 };
  let storedErrors = 0;
  let pendingErrors: RowError[] = [];
  let batch: Prepared[] = [];
  const seen = new Set<string>();
  // The same sighting under two different IDs in one file: first row number by sighting.
  const seenSightings = new Map<string, number>();
  let mapping: ColumnMapping = job.column_mapping ?? {};
  let mappingProblem: string | null = null;

  async function flushErrors() {
    if (!pendingErrors.length) return;
    const room = Math.max(0, MAX_STORED_ERRORS - storedErrors);
    const toStore = pendingErrors.slice(0, room).map((e) => ({
      import_job_id: job.id, row_number: e.row_number, field: e.field, code: e.code, message: e.message,
      raw: e.raw ? sql.json(e.raw) : null,
    }));
    if (toStore.length) {
      await sql`INSERT INTO import_errors ${sql(toStore, "import_job_id", "row_number", "field", "code", "message", "raw")}`;
      storedErrors += toStore.length;
    }
    pendingErrors = [];
  }

  async function flushBatch() {
    if (!batch.length) return;
    await resolveSpecies(batch);
    await enrichSpecies(batch);
    const prepared = batch.map((r) => {
      const sp = speciesCache.get(keyOf(r));
      return {
        species_id: sp && sp.id > 0 ? sp.id : null,
        scientific_name: r.scientific_name,
        common_name: r.common_name,
        category_id: categoryFor(r) ?? sp?.category_id ?? null,
        observed_on: r.observed_on,
        latitude: r.latitude,
        longitude: r.longitude,
        coordinate_uncertainty_m: r.coordinate_uncertainty_m,
        individual_count: r.individual_count,
        basis_of_record: r.basis_of_record,
        locality: r.locality,
        recorded_by: r.recorded_by,
        source_id: job.source_id,
        source_record_id: r.source_record_id,
        source_url:
          r.source_url ??
          (job.record_url_template && !r.source_record_id.startsWith("h:")
            ? job.record_url_template.replace("{id}", encodeURIComponent(r.source_record_id))
            : null),
        original_url: r.original_url,
        license: r.license ?? job.source_license,
        dataset_name: r.dataset_name,
        import_job_id: job.id,
        is_sensitive: sp?.is_sensitive ?? false,
      };
    });

    // Exact repeats of records already in PawMap are skipped and listed in the error report.
    const repeats = await findRepeatObservations(prepared, job.source_id);
    for (const [i, id] of repeats) {
      counters.duplicates++;
      counters.skipped++;
      pendingErrors.push({
        row_number: batch[i].rowNumber, field: null, code: "already_recorded",
        message: `Already in PawMap as record #${id} (same species, place, date and observer)`, raw: null,
      });
    }
    const rows = repeats.size ? prepared.filter((_, i) => !repeats.has(i)) : prepared;
    if (!rows.length) {
      batch = [];
      return;
    }

    if (job.dry_run) {
      const ids = rows.map((r) => r.source_record_id);
      const existing = await sql<{ source_record_id: string }[]>`
        SELECT source_record_id FROM observations WHERE source_id = ${job.source_id} AND source_record_id = ANY(${ids})`;
      const existingCount = existing.length;
      if (job.mode === "upsert") counters.updated += existingCount;
      else counters.skipped += existingCount;
      counters.inserted += rows.length - existingCount;
    } else if (job.mode === "upsert") {
      const result = await sql<{ inserted: boolean }[]>`
        INSERT INTO observations ${sql(rows)}
        ON CONFLICT (source_id, source_record_id) DO UPDATE SET
          species_id = EXCLUDED.species_id, scientific_name = EXCLUDED.scientific_name,
          common_name = EXCLUDED.common_name, category_id = EXCLUDED.category_id,
          observed_on = EXCLUDED.observed_on, latitude = EXCLUDED.latitude, longitude = EXCLUDED.longitude,
          coordinate_uncertainty_m = EXCLUDED.coordinate_uncertainty_m,
          individual_count = EXCLUDED.individual_count, basis_of_record = EXCLUDED.basis_of_record,
          locality = EXCLUDED.locality, recorded_by = EXCLUDED.recorded_by, source_url = EXCLUDED.source_url,
          original_url = EXCLUDED.original_url, license = EXCLUDED.license, dataset_name = EXCLUDED.dataset_name,
          import_job_id = EXCLUDED.import_job_id, is_sensitive = EXCLUDED.is_sensitive,
          -- a moved point needs its administrative areas recomputed
          region_code = CASE WHEN observations.latitude = EXCLUDED.latitude AND observations.longitude = EXCLUDED.longitude
                             THEN observations.region_code END,
          province_code = CASE WHEN observations.latitude = EXCLUDED.latitude AND observations.longitude = EXCLUDED.longitude
                               THEN observations.province_code END,
          city_code = CASE WHEN observations.latitude = EXCLUDED.latitude AND observations.longitude = EXCLUDED.longitude
                           THEN observations.city_code END,
          barangay_code = CASE WHEN observations.latitude = EXCLUDED.latitude AND observations.longitude = EXCLUDED.longitude
                               THEN observations.barangay_code END
        RETURNING (xmax = 0) AS inserted`;
      const inserted = result.filter((r) => r.inserted).length;
      counters.inserted += inserted;
      counters.updated += result.length - inserted;
    } else {
      const result = await sql`
        INSERT INTO observations ${sql(rows)}
        ON CONFLICT (source_id, source_record_id) DO NOTHING
        RETURNING id`;
      counters.inserted += result.length;
      counters.skipped += rows.length - result.length;
    }
    batch = [];
  }

  async function saveProgress(message?: string) {
    await flushErrors();
    const [state] = await sql<{ cancel_requested: boolean }[]>`
      UPDATE import_jobs SET
        total_rows = ${estimatedTotal}, processed_rows = ${counters.processed},
        inserted_rows = ${counters.inserted}, updated_rows = ${counters.updated},
        skipped_rows = ${counters.skipped}, error_rows = ${counters.errors},
        duplicate_rows = ${counters.duplicates}
      WHERE id = ${job.id}
      RETURNING cancel_requested`;
    const fraction = estimatedTotal ? Math.min(0.9, (counters.processed / estimatedTotal) * 0.9) : 0.5;
    await progress(fraction, message ?? `Processed ${counters.processed.toLocaleString()} rows`);
    return state?.cancel_requested ?? false;
  }

  let cancelled = false;
  let rowNumber = 1;
  try {
    for await (const raw of readRecords(job, (headers) => {
      if (!job.column_mapping || Object.keys(job.column_mapping).length === 0) mapping = autoMapColumns(headers);
      const missing = missingRequired(mapping);
      if (missing.length) mappingProblem = `The file has no column for: ${missing.join(", ")}`;
    })) {
      if (mappingProblem) break;
      rowNumber++;
      counters.processed++;
      const { row, errors } = prepareRow(raw, mapping, rowNumber);
      if (errors.length) {
        counters.errors++;
        pendingErrors.push(...errors);
        continue;
      }
      if (seen.has(row!.source_record_id)) {
        counters.duplicates++;
        counters.skipped++;
        pendingErrors.push({
          row_number: rowNumber, field: "source_record_id", code: "duplicate_in_file",
          message: `Record ${row!.source_record_id} already appeared earlier in this file`, raw,
        });
        continue;
      }
      seen.add(row!.source_record_id);
      const sighting = sightingKey(row!);
      const firstRow = sighting ? seenSightings.get(sighting) : undefined;
      if (firstRow) {
        counters.duplicates++;
        counters.skipped++;
        pendingErrors.push({
          row_number: rowNumber, field: null, code: "repeat_in_file",
          message: `Same sighting as row ${firstRow} (species, place, date and observer)`, raw,
        });
        continue;
      }
      if (sighting) seenSightings.set(sighting, rowNumber);
      batch.push(row!);
      if (batch.length >= BATCH_SIZE) {
        await flushBatch();
        if (await saveProgress()) {
          cancelled = true;
          break;
        }
      }
    }
    if (mappingProblem) throw new Error(mappingProblem);
    if (!cancelled) await flushBatch();
    await saveProgress();
  } catch (err) {
    await flushErrors().catch(() => {});
    const message = err instanceof Error ? err.message : String(err);
    await sql`
      UPDATE import_jobs SET status = 'failed', error_message = ${message}, finished_at = now(),
        processed_rows = ${counters.processed}, inserted_rows = ${counters.inserted},
        updated_rows = ${counters.updated}, error_rows = ${counters.errors}
      WHERE id = ${job.id}`;
    await notify("import.finished", [job.created_by], {
      file: job.file_name, outcome: "failed", inserted: counters.inserted, errors: counters.errors,
    }, `/admin/datasets/imports/${job.id}`);
    throw err;
  }

  let duplicatesFlagged = 0;
  if (!job.dry_run && !cancelled && counters.inserted + counters.updated > 0) {
    await progress(0.92, "Assigning regions, provinces, cities and barangays…");
    await sql`SELECT assign_observation_areas(${job.id})`;
    await progress(0.95, "Updating species statistics…");
    await sql`SELECT refresh_species_stats()`;
    await progress(0.97, "Checking for possible duplicate records…");
    duplicatesFlagged = await detectObservationDuplicates({
      jobId: job.id,
      radiusM: settings["duplicates.observation_radius_m"],
      days: settings["duplicates.observation_days"],
    });
  }

  const status = cancelled ? "cancelled" : counters.errors > 0 ? "completed_with_errors" : "completed";
  await sql`
    UPDATE import_jobs SET status = ${status}, finished_at = now(), total_rows = ${counters.processed},
      column_mapping = ${sql.json(mapping as never)}
    WHERE id = ${job.id}`;
  await sql`UPDATE data_sources SET retrieved_at = coalesce(retrieved_at, now()) WHERE id = ${job.source_id}`;

  const summary = {
    processed: counters.processed, inserted: counters.inserted, updated: counters.updated,
    skipped: counters.skipped, errors: counters.errors, duplicatesInFile: counters.duplicates,
    duplicatesFlagged, dryRun: job.dry_run,
  };
  await audit({
    actor: null,
    action: job.dry_run ? "dataset.validated" : "dataset.imported",
    entityType: "import_job",
    entityId: job.id,
    summary: `${job.dry_run ? "Validated" : "Imported"} ${job.file_name} into ${job.source_name}: ${counters.inserted.toLocaleString()} new, ${counters.updated.toLocaleString()} updated, ${counters.errors.toLocaleString()} rejected`,
    details: summary,
  });
  await notify("import.finished", [job.created_by], {
    file: job.file_name,
    outcome: job.dry_run ? "validated" : status === "cancelled" ? "cancelled" : "finished",
    inserted: counters.inserted.toLocaleString(),
    errors: counters.errors.toLocaleString(),
  }, `/admin/datasets/imports/${job.id}`);
  return summary;
}
