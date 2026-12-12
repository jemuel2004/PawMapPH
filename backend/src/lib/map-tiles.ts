import { sql } from "@/config/database";
import { observationWhere, type ObservationFilters } from "@/lib/record-filters";

const WORLD = 40075016.685578488;

/** Grid cell in Web Mercator metres: 6 cells per tile side, so at least 85 px on screen. */
export const cellSize = (z: number) => WORLD / 2 ** z / 6;

/** What the viewer may see: exact places, or sensitive species on a coarse grid of this many degrees. */
export type Precision = { precise: boolean; sensitiveGridDeg: number };

/**
 * The records drawn inside the box `b.env` of the surrounding query, with the place they are
 * drawn at as `g`. Sensitive species are snapped to a coarse grid unless the viewer may see
 * exact places.
 */
export function recordsDrawnIn(filters: ObservationFilters, { precise, sensitiveGridDeg: grid }: Precision) {
  const where = observationWhere(filters, precise);
  const columns = sql`o.id, o.is_sensitive, o.species_id, o.common_name, o.scientific_name, o.observed_on`;
  if (precise) {
    return sql`
      SELECT ${columns}, o.geom_3857 AS g
        FROM observations o, b
       WHERE o.geom_3857 && b.env AND o.status = 'active' ${where}`;
  }
  // Snapping moves a point by up to half a grid cell (about grid * 111 km), so look around the box too.
  return sql`
      SELECT ${columns}, o.geom_3857 AS g
        FROM observations o, b
       WHERE o.geom_3857 && b.env AND o.status = 'active' AND NOT o.is_sensitive ${where}
      UNION ALL
      SELECT ${columns}, s.g
        FROM observations o, b
        CROSS JOIN LATERAL (SELECT ST_Transform(ST_SnapToGrid(o.geom, ${grid}), 3857) AS g) s
       WHERE o.geom_3857 && ST_Expand(b.env, ${grid * 111_320}) AND o.status = 'active' AND o.is_sensitive
         AND s.g && b.env ${where}`;
}

/**
 * Renders one Mapbox Vector Tile of observations. Points are aggregated on a
 * grid (`cellSize`), so a tile never carries more than about forty features,
 * even over 100k+ records. Single-record cells keep their place and their id,
 * so they can be opened directly; groups are drawn halfway between their
 * records' average and the middle of the cell, which keeps neighbours from
 * touching.
 */
export async function renderObservationTile(z: number, x: number, y: number, filters: ObservationFilters, precision: Precision): Promise<Buffer> {
  const cell = cellSize(z);
  const [row] = await sql<{ mvt: Buffer | null }[]>`
    WITH b AS (SELECT ST_TileEnvelope(${z}, ${x}, ${y}) AS env),
    pts AS (${recordsDrawnIn(filters, precision)}),
    grid AS (SELECT id, is_sensitive, ST_X(g) AS x, ST_Y(g) AS y, ${cell}::float8 AS cell FROM pts),
    cells AS (
      SELECT count(*)::int AS n, min(id) AS id, bool_or(is_sensitive) AS sensitive,
             avg(x) AS x, avg(y) AS y, (floor(x / cell) + 0.5) * cell AS mid_x, (floor(y / cell) + 0.5) * cell AS mid_y
        FROM grid
       GROUP BY cell, floor(x / cell), floor(y / cell)
    )
    SELECT ST_AsMVT(t, 'observations', 4096, 'geom') AS mvt
      FROM (
        SELECT c.n AS count,
               CASE WHEN c.n = 1 THEN c.id END AS id,
               CASE WHEN c.n = 1 THEN c.sensitive END AS sensitive,
               ST_AsMVTGeom(
                 ST_SetSRID(CASE WHEN c.n = 1 THEN ST_MakePoint(c.x, c.y) ELSE ST_MakePoint((c.x + c.mid_x) / 2, (c.y + c.mid_y) / 2) END, 3857),
                 b.env, 4096, 64, true) AS geom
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
