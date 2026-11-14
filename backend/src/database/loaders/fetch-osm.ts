/**
 * Downloads veterinary clinics and animal shelters in the Philippines from
 * OpenStreetMap (Overpass API) into data/raw/osm-ph-animal-services.json.
 * The seed script loads them as unverified listings (ODbL attribution kept).
 */
import fs from "node:fs";
import path from "node:path";
import { RAW_DIR, ensureDir, fetchWithRetry } from "./util";

const QUERY = `[out:json][timeout:180];
area["ISO3166-1"="PH"][admin_level=2]->.ph;
(
  nwr["amenity"="veterinary"](area.ph);
  nwr["amenity"="animal_shelter"](area.ph);
);
out center tags;`;

async function main() {
  console.log("Querying Overpass API (this can take a minute)…");
  const res = await fetchWithRetry("https://overpass-api.de/api/interpreter", {
    method: "POST",
    headers: { "Content-Type": "application/x-www-form-urlencoded" },
    body: new URLSearchParams({ data: QUERY }).toString(),
  });
  if (!res) throw new Error("Overpass returned 404");
  const body = (await res.json()) as { elements: unknown[]; osm3s?: { timestamp_osm_base?: string } };
  ensureDir(RAW_DIR);
  const out = path.join(RAW_DIR, "osm-ph-animal-services.json");
  fs.writeFileSync(
    out,
    JSON.stringify({ retrievedAt: new Date().toISOString(), osmBase: body.osm3s?.timestamp_osm_base, elements: body.elements }),
  );
  console.log(`Saved ${body.elements.length} features to ${out}`);
}

main().catch((err) => {
  console.error(err);
  process.exitCode = 1;
});
