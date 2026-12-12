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
  return [...areas, ...places.filter((p) => !isListed(p, areas))];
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

/** An area or place name in plain letters: "Las Piñas" becomes "las pinas". */
const plain = (name: string) => name.normalize("NFD").replace(/\p{M}/gu, "").toLowerCase();
const plainSql = (name: ReturnType<typeof sql>) => sql`translate(lower(${name}), 'áéíóúñ', 'aeioun')`;

// What people shorten or add when they type an address.
const LONG: Record<string, string> = { sto: "santo", sta: "santa", gen: "general" };
const ADDED = new Set(["brgy", "bgy", "barangay"]);
const words = (q: string) => plain(q).split(/[^a-z0-9]+/).filter((w) => w && !ADDED.has(w)).map((w) => LONG[w] ?? w).slice(0, 8);

type AreaHit = { kind: "city" | "barangay"; code: string; name: string; parent: string; lng: number; lat: number };

/**
 * Cities and barangays by the words of their name. Further words can name the town or province
 * they are in ("Poblacion San Esteban"), as many barangays share a name.
 */
async function searchAreas(q: string) {
  const typed = words(q);
  if (!typed.length) return [];
  const patterns = typed.map(likePattern);
  const term = typed.join(" ");
  const city = plainSql(sql`c.name`), barangay = plainSql(sql`b.name`), place = plainSql(sql`c.name || ' ' || p.name`);
  // An area without a stored centre gets a point inside its outline; one with neither can't be shown.
  return sql<AreaHit[]>`
    SELECT kind, code, name, parent, ST_X(point) AS lng, ST_Y(point) AS lat FROM (
      (SELECT 'city' AS kind, c.code, c.name, p.name AS parent, coalesce(c.centroid, ST_PointOnSurface(c.geom)) AS point,
              similarity(${city}, ${term}) AS score
         FROM cities c JOIN provinces p ON p.code = c.province_code
        WHERE ${city} LIKE ANY(${patterns}) AND ${place} LIKE ALL(${patterns}) AND (c.centroid IS NOT NULL OR c.geom IS NOT NULL)
        ORDER BY score DESC, c.name LIMIT 6)
      UNION ALL
      (SELECT 'barangay', b.code, b.name, c.name || ', ' || p.name, coalesce(b.centroid, ST_PointOnSurface(b.geom)),
              greatest(similarity(${barangay}, ${term}), similarity(${barangay} || ' ' || ${city}, ${term})) AS score
         FROM barangays b JOIN cities c ON c.code = b.city_code JOIN provinces p ON p.code = c.province_code
        WHERE ${barangay} LIKE ANY(${patterns}) AND (${barangay} || ' ' || ${place}) LIKE ALL(${patterns}) AND (b.centroid IS NOT NULL OR b.geom IS NOT NULL)
        ORDER BY score DESC, b.name LIMIT 6)
    ) areas
    ORDER BY kind DESC, score DESC, name`;
}

/** Whether a hit from OpenStreetMap is an area we already list (the middle of a city can be far from its town). */
function isListed(place: { name: string; lng: number; lat: number }, areas: AreaHit[]) {
  const key = (name: string) => words(name).filter((w) => w !== "city" && w !== "of").join(" ");
  return areas.some((a) => {
    const reach = a.kind === "city" ? 0.5 : 0.05;
    return key(a.name) === key(place.name) && Math.abs(a.lng - place.lng) < reach && Math.abs(a.lat - place.lat) < reach;
  });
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
