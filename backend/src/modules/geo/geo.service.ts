import { likePattern } from "@pawmap/shared/list-params";
import { sql } from "@/config/database";
import { isWithinPhilippines, listBarangays, listCities, listProvinces, listRegions, locateAdminArea } from "@/lib/geo";
import { searchPlaces, streetAddress } from "@/lib/map-services";

/** Reverse geocode a point to region, province, city and barangay. */
export async function locate(lat: number, lng: number) {
  if (!isWithinPhilippines(lat, lng)) return { outside: true };
  return locateAdminArea(lat, lng);
}

/** Options for cascading area selects. Returns null when a parent is required but missing. */
export async function areas(level: "regions" | "provinces" | "cities" | "barangays", parent?: string) {
  if (level === "regions") return listRegions();
  if (level === "provinces") return listProvinces(parent ?? null);
  if (!parent) return null;
  return level === "cities" ? listCities(parent) : listBarangays(parent);
}

const TABLE = { region: "regions", province: "provinces", city: "cities", barangay: "barangays" } as const;

/** Bounding box [minLng, minLat, maxLng, maxLat] of an area, or null if unknown. */
export async function bounds(level: keyof typeof TABLE, code: string) {
  const [row] = await sql.unsafe<{ b: string | null }[]>(
    `SELECT ST_AsGeoJSON(ST_Envelope(geom))::text AS b FROM ${TABLE[level]} WHERE code = $1`,
    [code],
  );
  if (!row?.b) return null;
  const coords = JSON.parse(row.b).coordinates[0] as number[][];
  const xs = coords.map((c) => c[0]);
  const ys = coords.map((c) => c[1]);
  return [Math.min(...xs), Math.min(...ys), Math.max(...xs), Math.max(...ys)];
}

/**
 * Cities and barangays whose names match (best first), then streets, landmarks
 * and establishments from OpenStreetMap. The area matches come from PawMap's own
 * data, so search still works when the place service is unavailable.
 */
export async function search(q: string) {
  if (q.length < 2) return [];
  const [areas, places] = await Promise.all([searchAreas(q), q.length >= 3 ? searchPlaces(q) : Promise.resolve([])]);
  return [...areas, ...places];
}

/** A readable address for a point: street and landmark when known, then barangay, city and province. */
export async function address(lat: number, lng: number) {
  if (!isWithinPhilippines(lat, lng)) return { outside: true as const };
  const [area, street] = await Promise.all([locateAdminArea(lat, lng), streetAddress(lat, lng)]);
  const areaLine = [area.barangayName && `Brgy. ${area.barangayName}`, area.cityName, area.provinceName].filter(Boolean).join(", ");
  return {
    street: street?.street ?? null,
    landmark: street?.landmark ?? null,
    area: areaLine || null,
    label: [street?.landmark, street?.street, areaLine].filter(Boolean).join(", ") || null,
    ...area,
  };
}

async function searchAreas(q: string) {
  const pattern = likePattern(q);
  return sql<{ kind: string; code: string; name: string; parent: string; lng: number; lat: number; score: number }[]>`
    (SELECT 'city' AS kind, c.code, c.name, p.name AS parent, ST_X(c.centroid) AS lng, ST_Y(c.centroid) AS lat,
            similarity(c.name, ${q}) AS score
       FROM cities c JOIN provinces p ON p.code = c.province_code
      WHERE c.name ILIKE ${pattern}
      ORDER BY score DESC, c.name LIMIT 6)
    UNION ALL
    (SELECT 'barangay' AS kind, b.code, b.name, c.name || ', ' || p.name AS parent,
            ST_X(b.centroid) AS lng, ST_Y(b.centroid) AS lat, similarity(b.name, ${q}) AS score
       FROM barangays b JOIN cities c ON c.code = b.city_code JOIN provinces p ON p.code = c.province_code
      WHERE b.name ILIKE ${pattern}
      ORDER BY score DESC, b.name LIMIT 6)`;
}

/** Simplified region or province polygons (GeoJSON) for choropleth maps. */
export async function shapes(level: "region" | "province") {
  const table = level === "region" ? "regions" : "provinces";
  const [row] = await sql.unsafe<{ fc: unknown }[]>(`
    SELECT json_build_object(
      'type', 'FeatureCollection',
      'features', json_agg(json_build_object(
        'type', 'Feature',
        'properties', json_build_object('code', code, 'name', name),
        'geometry', ST_AsGeoJSON(ST_SimplifyPreserveTopology(geom, 0.008), 4)::json
      ))
    ) AS fc
    FROM ${table} WHERE geom IS NOT NULL`);
  return row.fc;
}
