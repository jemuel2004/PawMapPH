import { sql, type Db } from "@/config/database";
import { refuse } from "@pawmap/shared/action";
import { PH_BOUNDS } from "@pawmap/shared/constants";

export type AdminArea = {
  regionCode: string | null;
  provinceCode: string | null;
  cityCode: string | null;
  barangayCode: string | null;
  regionName: string | null;
  provinceName: string | null;
  cityName: string | null;
  barangayName: string | null;
};

export function isWithinPhilippines(lat: number, lng: number) {
  return (
    lat >= PH_BOUNDS.minLat && lat <= PH_BOUNDS.maxLat && lng >= PH_BOUNDS.minLng && lng <= PH_BOUNDS.maxLng
  );
}

/** Reverse geocodes a point to region / province / city / barangay using PostGIS. */
export async function locateAdminArea(lat: number, lng: number, db: Db = sql): Promise<AdminArea> {
  const [row] = await db<Record<string, string | null>[]>`
    SELECT l.region_code, l.province_code, l.city_code, l.barangay_code,
           r.name AS region_name, p.name AS province_name, c.name AS city_name, b.name AS barangay_name
      FROM locate_admin_area(${lng}, ${lat}) l
      LEFT JOIN regions r ON r.code = l.region_code
      LEFT JOIN provinces p ON p.code = l.province_code
      LEFT JOIN cities c ON c.code = l.city_code
      LEFT JOIN barangays b ON b.code = l.barangay_code`;
  return {
    regionCode: row?.region_code ?? null,
    provinceCode: row?.province_code ?? null,
    cityCode: row?.city_code ?? null,
    barangayCode: row?.barangay_code ?? null,
    regionName: row?.region_name ?? null,
    provinceName: row?.province_name ?? null,
    cityName: row?.city_name ?? null,
    barangayName: row?.barangay_name ?? null,
  };
}

/** The area of a place that has to be in the Philippines: on land, or close to the coast. */
export async function locateOnLand(lat: number, lng: number, db: Db = sql) {
  const area = await locateAdminArea(lat, lng, db);
  if (!area.provinceCode) throw refuse("That location isn't inside the Philippines. Move the pin onto land.", { latitude: "Choose a location inside the Philippines" });
  return area;
}

/** The barangay someone chose for their pin, if it is in the city the pin is in; otherwise the one found for the pin. */
export function chosenBarangay(chosen: string | null | undefined, area: AdminArea) {
  return chosen && area.cityCode && chosen.startsWith(area.cityCode.slice(0, 7)) ? chosen : area.barangayCode;
}

export type AreaOption = { code: string; name: string };

const listCache = new Map<string, AreaOption[]>();

async function cached(key: string, load: () => Promise<AreaOption[]>) {
  const hit = listCache.get(key);
  if (hit) return hit;
  const rows = await load();
  listCache.set(key, rows);
  return rows;
}

export const listRegions = () =>
  cached("regions", () => sql<AreaOption[]>`SELECT code, name FROM regions ORDER BY code`);

export const listProvinces = (regionCode?: string | null) =>
  cached(`prov:${regionCode ?? "all"}`, () =>
    regionCode
      ? sql<AreaOption[]>`SELECT code, name FROM provinces WHERE region_code = ${regionCode} ORDER BY name`
      : sql<AreaOption[]>`SELECT code, name FROM provinces ORDER BY name`,
  );

export const listCities = (provinceCode: string) =>
  cached(`city:${provinceCode}`, () =>
    sql<AreaOption[]>`SELECT code, name FROM cities WHERE province_code = ${provinceCode} ORDER BY name`,
  );

export const listBarangays = (cityCode: string) =>
  cached(`brgy:${cityCode}`, () =>
    sql<AreaOption[]>`SELECT code, name FROM barangays WHERE city_code = ${cityCode} ORDER BY name`,
  );

export function clearAreaCache() {
  listCache.clear();
}

/** "Brgy. X, City Y, Province Z" from whatever parts are known. */
export function formatArea(parts: {
  barangay_name?: string | null;
  city_name?: string | null;
  province_name?: string | null;
}) {
  return [parts.barangay_name, parts.city_name, parts.province_name].filter(Boolean).join(", ");
}
