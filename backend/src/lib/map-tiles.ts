import { sql } from "@/config/database";
import type { PendingQuery, Row } from "postgres";

export type ObservationFilters = {
  category: number | null;
  species: number | null;
  iucn: string | null; // a code, or "threatened"
  region: string | null;
  province: string | null;
  city: string | null;
  fromYear: number | null;
  toYear: number | null;
  verification: string | null;
  source: number | null;
};

const IUCN = new Set(["EX", "EW", "CR", "EN", "VU", "NT", "LC", "DD", "NE"]);
const int = (v: string | null) => (v && /^\d+$/.test(v) ? Number(v) : null);
const code = (v: string | null) => (v && /^\d{9,10}$/.test(v) ? v.padStart(10, "0") : null);

export function readObservationFilters(params: URLSearchParams): ObservationFilters {
  const iucn = params.get("iucn");
  const verification = params.get("verification");
  return {
    category: int(params.get("category")),
    species: int(params.get("species")),
    iucn: iucn === "threatened" || (iucn && IUCN.has(iucn)) ? iucn : null,
    region: code(params.get("region")),
    province: code(params.get("province")),
    city: code(params.get("city")),
    fromYear: int(params.get("from")),
    toYear: int(params.get("to")),
    verification: verification && ["unverified", "verified", "flagged", "rejected"].includes(verification) ? verification : null,
    source: int(params.get("source")),
  };
}

/** SQL fragments for the filters, applied to an `observations o` alias. */
export function observationWhere(f: ObservationFilters): PendingQuery<Row[]>[] {
  return [
    f.category ? sql`AND o.category_id = ${f.category}` : sql``,
    f.species ? sql`AND o.species_id = ${f.species}` : sql``,
    f.iucn === "threatened"
      ? sql`AND o.species_id IN (SELECT id FROM species WHERE iucn_status IN ('CR', 'EN', 'VU'))`
      : f.iucn
        ? sql`AND o.species_id IN (SELECT id FROM species WHERE iucn_status = ${f.iucn})`
        : sql``,
    f.region ? sql`AND o.region_code = ${f.region}` : sql``,
    f.province ? sql`AND o.province_code = ${f.province}` : sql``,
    f.city ? sql`AND o.city_code = ${f.city}` : sql``,
    f.fromYear ? sql`AND o.observed_on >= make_date(${f.fromYear}, 1, 1)` : sql``,
    f.toYear ? sql`AND o.observed_on < make_date(${f.toYear + 1}, 1, 1)` : sql``,
    f.verification ? sql`AND o.verification_status = ${f.verification}` : sql`AND o.verification_status <> 'rejected'`,
    f.source ? sql`AND o.source_id = ${f.source}` : sql``,
  ];
}

const WORLD = 40075016.685578488;

/** Grid cell in Web Mercator metres: 10 cells per tile side, about 50 px on screen. */
export const cellSize = (z: number) => WORLD / 2 ** z / 10;

/**
 * Renders one Mapbox Vector Tile of observations. Points are aggregated on a
 * grid (10 cells per tile side, roughly one marker per 50 px) so a tile never
 * carries more than a hundred features, even over 100k+ records. Single-record
 * cells keep their id so they can be opened directly. Sensitive species are
 * snapped to a coarse grid unless the viewer may see exact locations.
 */
export async function renderObservationTile(
  z: number,
  x: number,
  y: number,
  filters: ObservationFilters,
  opts: { precise: boolean; sensitiveGridDeg: number },
): Promise<Buffer> {
  const where = observationWhere(filters);
  const cell = cellSize(z);
  const grid = opts.sensitiveGridDeg;
  // Sensitive points can be displaced by up to half a grid cell (~ grid * 111 km).
  const expand = grid * 111_320;

  const points = opts.precise
    ? sql`
        SELECT o.id, o.is_sensitive, o.geom_3857 AS g
          FROM observations o, b
         WHERE o.geom_3857 && b.env AND o.status = 'active' ${where}`
    : sql`
        SELECT o.id, false AS is_sensitive, o.geom_3857 AS g
          FROM observations o, b
         WHERE o.geom_3857 && b.env AND o.status = 'active' AND NOT o.is_sensitive ${where}
        UNION ALL
        SELECT o.id, true AS is_sensitive, s.g
          FROM observations o, b
          CROSS JOIN LATERAL (SELECT ST_Transform(ST_SnapToGrid(o.geom, ${grid}), 3857) AS g) s
         WHERE o.geom_3857 && ST_Expand(b.env, ${expand}) AND o.status = 'active' AND o.is_sensitive
           AND s.g && b.env ${where}`;

  const [row] = await sql<{ mvt: Buffer | null }[]>`
    WITH b AS (SELECT ST_TileEnvelope(${z}, ${x}, ${y}) AS env),
    pts AS (${points}),
    cells AS (
      SELECT count(*)::int AS n, min(id) AS id, bool_or(is_sensitive) AS sensitive, ST_Centroid(ST_Collect(g)) AS g
        FROM pts
       GROUP BY floor(ST_X(g) / ${cell}), floor(ST_Y(g) / ${cell})
    )
    SELECT ST_AsMVT(t, 'observations', 4096, 'geom') AS mvt
      FROM (
        SELECT c.n AS count,
               CASE WHEN c.n = 1 THEN c.id END AS id,
               CASE WHEN c.n = 1 THEN c.sensitive END AS sensitive,
               ST_AsMVTGeom(c.g, b.env, 4096, 64, true) AS geom
          FROM cells c, b
      ) t
     WHERE t.geom IS NOT NULL`;
  return row?.mvt ?? Buffer.alloc(0);
}

// --- Small in-process tile cache (tiles are expensive at low zoom) --------

type Entry = { at: number; buf: Buffer };
const TTL = 5 * 60_000;
const MAX = 3000;

declare global {
  var __pawmapTileCache: Map<string, Entry> | undefined;
}
const cache: Map<string, Entry> = (globalThis.__pawmapTileCache ??= new Map());

export function getCachedTile(key: string) {
  const hit = cache.get(key);
  if (!hit) return null;
  if (Date.now() - hit.at > TTL) {
    cache.delete(key);
    return null;
  }
  // Refresh recency (Map keeps insertion order).
  cache.delete(key);
  cache.set(key, hit);
  return hit.buf;
}

export function setCachedTile(key: string, buf: Buffer) {
  cache.set(key, { at: Date.now(), buf });
  while (cache.size > MAX) cache.delete(cache.keys().next().value!);
}

/** Called after imports and record edits so the map reflects changes. */
export function clearTileCache() {
  cache.clear();
}
