/**
 * Downloads georeferenced animal occurrence records for the Philippines from
 * the GBIF occurrence API and writes data/raw/gbif-ph-animals.csv, ready for
 * the admin dataset importer.
 *
 * The sample is spread across taxonomic classes (square-root weighting so
 * birds do not drown out everything else) and across time periods. Finished
 * chunks are cached in data/cache/gbif so an interrupted run resumes.
 *
 *   npm run data:gbif                 # ~125k records
 *   npm run data:gbif -- --target 20000
 */
import fs from "node:fs";
import path from "node:path";
import { stringify } from "csv-stringify/sync";
import { mediumPhotoUrl, normalizeLicense } from "@/lib/photo-licenses";
import { CACHE_DIR, RAW_DIR, cachedJson, ensureDir, fetchJson, mapLimit } from "./util";

const API = "https://api.gbif.org/v1";
const targetArg = process.argv.indexOf("--target");
const TARGET = targetArg > 0 ? Number(process.argv[targetArg + 1]) : 125_000;
const PAGE = 300;
const BASE_QUERY =
  "country=PH&taxonKey=1&hasCoordinate=true&hasGeospatialIssue=false&occurrenceStatus=PRESENT";
const PERIODS = [
  { id: "2020-2026", range: "2020,2026", share: 0.45 },
  { id: "2010-2019", range: "2010,2019", share: 0.3 },
  { id: "1990-2009", range: "1990,2009", share: 0.15 },
  { id: "1800-1989", range: "1800,1989", share: 0.1 },
];
// Groups the public cares most about get a bit more of the budget.
const BOOST: Record<number, number> = { 359: 1.7, 11592253: 1.4, 131: 1.4, 11418114: 1.5 };

const chunkDir = ensureDir(path.join(CACHE_DIR, "gbif", "chunks"));

type Occurrence = Record<string, unknown> & {
  key: number;
  media?: { type?: string; identifier?: string; license?: string; creator?: string; rightsHolder?: string }[];
};

type Row = Record<string, string | number | null>;

function pickImage(o: Occurrence) {
  const img = (o.media ?? []).find(
    (m) => m.type === "StillImage" && m.identifier && m.license && !/\/nd\//i.test(m.license),
  );
  if (!img?.identifier) return { url: null, license: null, creator: null };
  const url = mediumPhotoUrl(img.identifier);
  return {
    url,
    license: normalizeLicense(img.license),
    creator: img.creator ?? img.rightsHolder ?? null,
  };
}

function toRow(o: Occurrence): Row | null {
  const lat = Number(o.decimalLatitude);
  const lng = Number(o.decimalLongitude);
  if (!Number.isFinite(lat) || !Number.isFinite(lng)) return null;
  const rank = String(o.taxonRank ?? "");
  const name =
    (o.species as string) ??
    (["GENUS", "FAMILY", "ORDER", "CLASS"].includes(rank)
      ? ((o.genus ?? o.family ?? o.order ?? o.class) as string)
      : (o.scientificName as string));
  if (!name) return null;
  const eventDate = typeof o.eventDate === "string" ? o.eventDate.slice(0, 10) : null;
  const observed =
    eventDate && /^\d{4}-\d{2}-\d{2}$/.test(eventDate)
      ? eventDate
      : o.year
        ? `${o.year}-${String(o.month ?? 1).padStart(2, "0")}-${String(o.day ?? 1).padStart(2, "0")}`
        : null;
  const image = pickImage(o);
  return {
    source_record_id: String(o.key),
    scientific_name: name,
    common_name: (o.vernacularName as string) ?? null,
    taxon_rank: rank || null,
    taxon_key: (o.speciesKey as number) ?? (o.taxonKey as number) ?? null,
    kingdom: (o.kingdom as string) ?? null,
    phylum: (o.phylum as string) ?? null,
    class: (o.class as string) ?? null,
    order: (o.order as string) ?? null,
    family: (o.family as string) ?? null,
    genus: (o.genus as string) ?? null,
    iucn_status: (o.iucnRedListCategory as string) ?? null,
    latitude: lat,
    longitude: lng,
    coordinate_uncertainty_m: (o.coordinateUncertaintyInMeters as number) ?? null,
    observed_on: observed,
    individual_count: (o.individualCount as number) ?? null,
    basis_of_record: (o.basisOfRecord as string) ?? null,
    locality: ((o.locality as string) ?? (o.verbatimLocality as string) ?? null)?.slice(0, 500) ?? null,
    state_province: (o.stateProvince as string) ?? null,
    recorded_by: ((o.recordedBy as string) ?? null)?.slice(0, 200) ?? null,
    license: normalizeLicense(o.license),
    dataset_key: (o.datasetKey as string) ?? null,
    source_url: `https://www.gbif.org/occurrence/${o.key}`,
    original_url: typeof o.references === "string" ? o.references : null,
    media_url: image.url,
    media_license: image.license,
    media_creator: image.creator,
  };
}

async function count(query: string) {
  const body = await fetchJson<{ count: number }>(`${API}/occurrence/search?${query}&limit=0`);
  return body?.count ?? 0;
}

async function fetchChunk(classKey: number, period: (typeof PERIODS)[number], quota: number) {
  const file = path.join(chunkDir, `${classKey}-${period.id}-${quota}.jsonl`);
  // Reuse a finished chunk for this class and period even if GBIF's counts
  // have shifted since and the recomputed quota differs slightly.
  const cached = fs.readdirSync(chunkDir).find((f) => f.startsWith(`${classKey}-${period.id}-`));
  if (cached) {
    return fs
      .readFileSync(path.join(chunkDir, cached), "utf8")
      .split("\n")
      .filter(Boolean)
      .map((l) => JSON.parse(l) as Row);
  }
  const rows: Row[] = [];
  // Deep offsets on huge result sets (e.g. birds since 2020) are slow on the
  // GBIF API and time out, so large chunks are paged year by year instead.
  const [startYear, endYear] = period.range.split(",").map(Number);
  const slices =
    quota > 3000
      ? Array.from({ length: endYear - startYear + 1 }, (_, i) => ({
          year: String(startYear + i),
          quota: Math.ceil(quota / (endYear - startYear + 1)),
        }))
      : [{ year: period.range, quota }];
  for (const slice of slices) {
    for (let offset = 0; offset < slice.quota; offset += PAGE) {
      const limit = Math.min(PAGE, slice.quota - offset);
      const url = `${API}/occurrence/search?${BASE_QUERY}&classKey=${classKey}&year=${slice.year}&limit=${limit}&offset=${offset}`;
      const body = await fetchJson<{ results: Occurrence[]; endOfRecords: boolean }>(url);
      if (!body) break;
      for (const o of body.results) {
        const row = toRow(o);
        if (row) rows.push(row);
      }
      if (body.endOfRecords) break;
    }
  }
  fs.writeFileSync(file, rows.map((r) => JSON.stringify(r)).join("\n"));
  return rows;
}

async function main() {
  console.log(`Planning a ~${TARGET.toLocaleString()} record sample…`);
  const facets = (await fetchJson<{
    count: number;
    facets: { counts: { name: string; count: number }[] }[];
  }>(`${API}/occurrence/search?${BASE_QUERY}&limit=0&facet=classKey&facetLimit=60`))!;
  const classes = facets.facets[0].counts.map((c) => ({ key: Number(c.name), count: c.count }));

  // Square-root weighted allocation, capped at what each class actually has.
  const weight = (c: { key: number; count: number }) => Math.sqrt(c.count) * (BOOST[c.key] ?? 1);
  const quotas = new Map<number, number>();
  let remaining = TARGET;
  let open = classes.slice();
  while (remaining > 50 && open.length) {
    const total = open.reduce((s, c) => s + weight(c), 0);
    const next: typeof open = [];
    let used = 0;
    for (const c of open) {
      const have = quotas.get(c.key) ?? 0;
      const share = Math.floor((remaining * weight(c)) / total);
      const give = Math.min(share, c.count - have);
      quotas.set(c.key, have + give);
      used += give;
      if (have + give < c.count) next.push(c);
    }
    if (used === 0) break;
    remaining -= used;
    open = next;
  }

  // Split each class quota across periods, carrying shortfalls forward.
  const tasks: { classKey: number; period: (typeof PERIODS)[number]; quota: number }[] = [];
  await mapLimit([...quotas.entries()], 6, async ([classKey, quota]) => {
    let carry = 0;
    for (const period of PERIODS) {
      const available = await count(`${BASE_QUERY}&classKey=${classKey}&year=${period.range}`);
      const want = Math.round(quota * period.share) + carry;
      const take = Math.min(want, available, 99_000);
      carry = want - take;
      if (take > 0) tasks.push({ classKey, period, quota: take });
    }
  });
  const planned = tasks.reduce((s, t) => s + t.quota, 0);
  console.log(`${quotas.size} classes, ${tasks.length} chunks, ${planned.toLocaleString()} records planned`);

  let fetched = 0;
  const results = await mapLimit(tasks, 4, async (t) => {
    const rows = await fetchChunk(t.classKey, t.period, t.quota);
    fetched += rows.length;
    console.log(`  class ${t.classKey} ${t.period.id}: ${rows.length} (total ${fetched.toLocaleString()})`);
    return rows;
  });

  // De-duplicate (period boundaries never overlap, but be safe) and attach dataset titles.
  const byKey = new Map<string, Row>();
  for (const rows of results) for (const r of rows) byKey.set(String(r.source_record_id), r);
  const rows = [...byKey.values()];

  const datasetKeys = [...new Set(rows.map((r) => r.dataset_key).filter(Boolean))] as string[];
  console.log(`Looking up ${datasetKeys.length} dataset titles…`);
  const titles = new Map<string, string>();
  await mapLimit(datasetKeys, 6, async (key) => {
    const ds = await cachedJson<{ title?: string }>(
      `${API}/dataset/${key}`,
      path.join(CACHE_DIR, "gbif", "datasets", `${key}.json`),
    );
    if (ds?.title) titles.set(key, ds.title);
  });
  for (const r of rows) r.dataset_name = r.dataset_key ? (titles.get(String(r.dataset_key)) ?? null) : null;

  ensureDir(RAW_DIR);
  const out = path.join(RAW_DIR, "gbif-ph-animals.csv");
  const columns = Object.keys(rows[0]);
  fs.writeFileSync(out, stringify(rows, { header: true, columns }));
  const licenses = rows.reduce<Record<string, number>>((acc, r) => {
    const k = String(r.license ?? "unknown");
    acc[k] = (acc[k] ?? 0) + 1;
    return acc;
  }, {});
  fs.writeFileSync(
    path.join(RAW_DIR, "gbif-ph-animals.meta.json"),
    JSON.stringify(
      {
        retrievedAt: new Date().toISOString(),
        api: `${API}/occurrence/search?${BASE_QUERY}`,
        records: rows.length,
        datasets: datasetKeys.length,
        licenses,
        citation:
          "GBIF.org occurrence search, country=PH, kingdom Animalia. Records retain their individual dataset licenses.",
      },
      null,
      2,
    ),
  );
  console.log(`Wrote ${rows.length.toLocaleString()} records to ${out}`);
  console.log("Licenses:", licenses);
}

main().catch((err) => {
  console.error(err);
  process.exitCode = 1;
});
