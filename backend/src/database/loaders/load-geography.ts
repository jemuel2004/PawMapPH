/**
 * Loads the Philippine administrative hierarchy (region → province/district →
 * city/municipality → barangay) with boundary polygons into PostGIS.
 *
 * Source: faeldon/philippines-json-maps (MIT), built from PSA PSGC 2026-3Q
 * shapefiles. Codes are 10-digit PSGC codes. Files are cached in data/cache.
 */
import path from "node:path";
import type { FeatureCollection, Geometry } from "geojson";
import { sql } from "@/config/database";
import { CACHE_DIR, cachedJson, chunk, mapLimit } from "./util";

const BASE = "https://raw.githubusercontent.com/faeldon/philippines-json-maps/master/latest/geojson";
const cacheRoot = path.join(CACHE_DIR, "boundaries");

type Props = Record<string, string | number | null>;
type FC = FeatureCollection<Geometry, Props>;

const code10 = (n: string | number) => String(n).padStart(10, "0");

function regionNames(raw: string) {
  const m = raw.match(/^(.*?)\s*\((.*)\)$/);
  if (!m) return { name: raw, short: raw.replace(/\s+Region$/, "") };
  const [, before, inside] = m;
  if (/^Region\s/i.test(before)) return { name: inside, short: before };
  return { name: before.replace(/\bIn\b/, "in"), short: inside };
}

function provinceName(raw: string) {
  let name = raw.replace(/\s*\(Not a Province\)\s*$/i, "");
  if (name.startsWith("NCR, ")) {
    const parts = name.slice(5).split(", ");
    const district = parts.find((p) => /District$/.test(p)) ?? parts[parts.length - 1];
    const city = parts.find((p) => p !== district);
    name = `NCR ${district}${city ? ` (${city.replace(/^City of /, "")})` : ""}`;
  }
  return name;
}

const cityKind = (level: unknown) =>
  level === "City" ? "city" : level === "SubMun" ? "submunicipality" : "municipality";

async function upsert(
  table: "regions" | "provinces" | "cities" | "barangays",
  rows: Record<string, unknown>[],
) {
  for (const batch of chunk(rows, 400)) {
    const json = sql.json(batch as never);
    if (table === "regions") {
      await sql`
        INSERT INTO regions (code, name, short_name, island_group, area_km2, geom, centroid)
        SELECT x.code, x.name, x.short_name, x.island_group, x.area_km2, g.geom, ST_PointOnSurface(g.geom)
        FROM jsonb_to_recordset(${json}::jsonb)
          AS x(code text, name text, short_name text, island_group text, area_km2 numeric, geometry jsonb)
        CROSS JOIN LATERAL (SELECT ST_Multi(ST_CollectionExtract(ST_MakeValid(
          ST_SetSRID(ST_GeomFromGeoJSON(x.geometry::text), 4326)), 3)) AS geom) g
        ON CONFLICT (code) DO UPDATE SET name = EXCLUDED.name, short_name = EXCLUDED.short_name,
          island_group = EXCLUDED.island_group, area_km2 = EXCLUDED.area_km2,
          geom = EXCLUDED.geom, centroid = EXCLUDED.centroid`;
    } else if (table === "provinces") {
      await sql`
        INSERT INTO provinces (code, region_code, name, kind, area_km2, geom, centroid)
        SELECT x.code, x.region_code, x.name, x.kind, x.area_km2, g.geom, ST_PointOnSurface(g.geom)
        FROM jsonb_to_recordset(${json}::jsonb)
          AS x(code text, region_code text, name text, kind text, area_km2 numeric, geometry jsonb)
        CROSS JOIN LATERAL (SELECT ST_Multi(ST_CollectionExtract(ST_MakeValid(
          ST_SetSRID(ST_GeomFromGeoJSON(x.geometry::text), 4326)), 3)) AS geom) g
        ON CONFLICT (code) DO UPDATE SET region_code = EXCLUDED.region_code, name = EXCLUDED.name,
          kind = EXCLUDED.kind, area_km2 = EXCLUDED.area_km2, geom = EXCLUDED.geom, centroid = EXCLUDED.centroid`;
    } else if (table === "cities") {
      await sql`
        INSERT INTO cities (code, province_code, region_code, name, kind, area_km2, geom, centroid)
        SELECT x.code, x.province_code, x.region_code, x.name, x.kind, x.area_km2, g.geom, ST_PointOnSurface(g.geom)
        FROM jsonb_to_recordset(${json}::jsonb)
          AS x(code text, province_code text, region_code text, name text, kind text, area_km2 numeric, geometry jsonb)
        CROSS JOIN LATERAL (SELECT ST_Multi(ST_CollectionExtract(ST_MakeValid(
          ST_SetSRID(ST_GeomFromGeoJSON(x.geometry::text), 4326)), 3)) AS geom) g
        ON CONFLICT (code) DO UPDATE SET province_code = EXCLUDED.province_code,
          region_code = EXCLUDED.region_code, name = EXCLUDED.name, kind = EXCLUDED.kind,
          area_km2 = EXCLUDED.area_km2, geom = EXCLUDED.geom, centroid = EXCLUDED.centroid`;
    } else {
      await sql`
        INSERT INTO barangays (code, city_code, name, geom, centroid)
        SELECT x.code, x.city_code, x.name, g.geom, ST_PointOnSurface(g.geom)
        FROM jsonb_to_recordset(${json}::jsonb) AS x(code text, city_code text, name text, geometry jsonb)
        CROSS JOIN LATERAL (SELECT ST_Multi(ST_CollectionExtract(ST_MakeValid(
          ST_SetSRID(ST_GeomFromGeoJSON(x.geometry::text), 4326)), 3)) AS geom) g
        ON CONFLICT (code) DO UPDATE SET city_code = EXCLUDED.city_code, name = EXCLUDED.name,
          geom = EXCLUDED.geom, centroid = EXCLUDED.centroid`;
    }
  }
}

const islandGroup = (code: string) => {
  const r = Number(code.slice(0, 2));
  if ([1, 2, 3, 4, 5, 13, 14, 17].includes(r)) return "luzon";
  if ([6, 7, 8, 18].includes(r)) return "visayas";
  return "mindanao";
};

async function main() {
  console.log("Regions…");
  const country = await cachedJson<FC>(
    `${BASE}/country/lowres/country.0.001.json`,
    path.join(cacheRoot, "country.json"),
  );
  if (!country) throw new Error("Country boundary file not found");
  const regions = country.features.map((f) => {
    const code = code10(f.properties.adm1_psgc!);
    const { name, short } = regionNames(String(f.properties.adm1_en));
    return { code, name, short_name: short, island_group: islandGroup(code),
      area_km2: f.properties.area_km2, geometry: f.geometry };
  });
  await upsert("regions", regions);

  console.log("Provinces and districts…");
  const provinceFiles = await mapLimit(regions, 6, (r) =>
    cachedJson<FC>(
      `${BASE}/regions/lowres/provdists-region-${Number(r.code)}.0.001.json`,
      path.join(cacheRoot, "regions", `${r.code}.json`),
    ),
  );
  const provinces = provinceFiles.flatMap((fc) =>
    (fc?.features ?? []).map((f) => ({
      code: code10(f.properties.adm2_psgc!),
      region_code: code10(f.properties.adm1_psgc!),
      name: provinceName(String(f.properties.adm2_en)),
      kind: f.properties.geo_level === "Prov" ? "province" : "district",
      area_km2: f.properties.area_km2,
      geometry: f.geometry,
    })),
  );
  await upsert("provinces", provinces);

  console.log(`Cities and municipalities for ${provinces.length} provinces…`);
  const cityFiles = await mapLimit(provinces, 8, (p) =>
    cachedJson<FC>(
      `${BASE}/provdists/lowres/municities-provdist-${Number(p.code)}.0.001.json`,
      path.join(cacheRoot, "provinces", `${p.code}.json`),
    ),
  );
  const cities = cityFiles.flatMap((fc, i) =>
    (fc?.features ?? []).map((f) => ({
      code: code10(f.properties.adm3_psgc!),
      province_code: provinces[i].code,
      region_code: provinces[i].region_code,
      name: String(f.properties.adm3_en),
      kind: cityKind(f.properties.geo_level),
      area_km2: f.properties.area_km2,
      geometry: f.geometry,
    })),
  );
  await upsert("cities", cities);

  console.log(`Barangays for ${cities.length} cities and municipalities (first run downloads ~20 MB)…`);
  let done = 0;
  const barangayFiles = await mapLimit(cities, 12, async (c) => {
    const fc = await cachedJson<FC>(
      `${BASE}/municities/lowres/bgysubmuns-municity-${Number(c.code)}.0.001.json`,
      path.join(cacheRoot, "cities", `${c.code}.json`),
    );
    if (++done % 200 === 0) console.log(`  ${done}/${cities.length}`);
    return fc;
  });
  const barangays = barangayFiles.flatMap((fc, i) =>
    (fc?.features ?? [])
      .filter((f) => f.properties.adm4_psgc)
      .map((f) => ({
        code: code10(f.properties.adm4_psgc!),
        city_code: cities[i].code,
        name: String(f.properties.adm4_en),
        geometry: f.geometry,
      })),
  );
  await upsert("barangays", barangays);

  const [counts] = await sql`
    SELECT (SELECT count(*) FROM regions)::int AS regions,
           (SELECT count(*) FROM provinces)::int AS provinces,
           (SELECT count(*) FROM cities)::int AS cities,
           (SELECT count(*) FROM barangays)::int AS barangays`;
  console.log("Loaded:", counts);
}

main()
  .catch((err) => {
    console.error(err);
    process.exitCode = 1;
  })
  .finally(() => sql.end({ timeout: 5 }));
