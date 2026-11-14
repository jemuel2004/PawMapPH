import { sql } from "@/config/database";
import type { Random } from "./random";

export type Place = {
  lat: number;
  lng: number;
  region_code: string;
  province_code: string;
  city_code: string;
  barangay_code: string;
  barangay_name: string;
  city_name: string;
};

/** City name + province name, so duplicates like "City of San Fernando" are unambiguous. */
export const CITIES = {
  quezonCity: ["Quezon City", "NCR Second District"],
  manila: ["City of Manila", "NCR First District (Manila)"],
  makati: ["City of Makati", "NCR Fourth District"],
  pasig: ["City of Pasig", "NCR Second District"],
  marikina: ["City of Marikina", "NCR Second District"],
  taguig: ["City of Taguig", "NCR Fourth District"],
  caloocan: ["City of Caloocan", "NCR Third District"],
  paranaque: ["City of Parañaque", "NCR Fourth District"],
  antipolo: ["City of Antipolo", "Rizal"],
  calamba: ["City of Calamba", "Laguna"],
  losBanos: ["Los Baños", "Laguna"],
  batangas: ["Batangas City", "Batangas"],
  sanFernandoPampanga: ["City of San Fernando", "Pampanga"],
  angeles: ["City of Angeles", "Pampanga"],
  olongapo: ["City of Olongapo", "Zambales"],
  baguio: ["City of Baguio", "Benguet"],
  naga: ["City of Naga", "Camarines Sur"],
  legazpi: ["City of Legazpi", "Albay"],
  puertoPrincesa: ["City of Puerto Princesa", "Palawan"],
  cebu: ["City of Cebu", "Cebu"],
  mandaue: ["City of Mandaue", "Cebu"],
  lapulapu: ["City of Lapu-Lapu", "Cebu"],
  iloilo: ["City of Iloilo", "Iloilo"],
  bacolod: ["City of Bacolod", "Negros Occidental"],
  dumaguete: ["City of Dumaguete", "Negros Oriental"],
  tagbilaran: ["City of Tagbilaran", "Bohol"],
  tacloban: ["City of Tacloban", "Leyte"],
  davao: ["City of Davao", "Davao del Sur"],
  cagayanDeOro: ["City of Cagayan De Oro", "Misamis Oriental"],
  zamboanga: ["City of Zamboanga", "Zamboanga del Sur"],
  generalSantos: ["City of General Santos", "South Cotabato"],
  butuan: ["City of Butuan", "Agusan del Norte"],
} as const satisfies Record<string, readonly [string, string]>;

export type CityKey = keyof typeof CITIES;

const barangayCache = new Map<CityKey, { code: string; name: string }[]>();

/** A random on-land point inside a random barangay of the city. */
export async function pointIn(city: CityKey, rand: Random): Promise<Place> {
  let barangays = barangayCache.get(city);
  if (!barangays) {
    const [cityName, provinceName] = CITIES[city];
    barangays = await sql<{ code: string; name: string }[]>`
      SELECT b.code, b.name
        FROM barangays b
        JOIN cities c ON c.code = b.city_code
        JOIN provinces p ON p.code = c.province_code
       WHERE c.name = ${cityName} AND p.name = ${provinceName} AND b.geom IS NOT NULL
       ORDER BY b.code`;
    if (!barangays.length) throw new Error(`No barangays found for ${cityName}, ${provinceName}`);
    barangayCache.set(city, barangays);
  }
  const b = rand.pick(barangays);
  const [p] = await sql<Place[]>`
    SELECT ST_Y(pt) AS lat, ST_X(pt) AS lng, c.region_code, c.province_code, c.code AS city_code,
           b.code AS barangay_code, b.name AS barangay_name, c.name AS city_name
      FROM barangays b
      JOIN cities c ON c.code = b.city_code
      CROSS JOIN LATERAL (
        SELECT (ST_Dump(ST_GeneratePoints(b.geom, 1, ${rand.int(1, 999_999)}))).geom AS pt
      ) g
     WHERE b.code = ${b.code}`;
  return { ...p, lat: Number(p.lat.toFixed(6)), lng: Number(p.lng.toFixed(6)) };
}
