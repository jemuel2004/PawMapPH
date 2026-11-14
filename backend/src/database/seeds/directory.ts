import fs from "node:fs";
import path from "node:path";
import { sql } from "@/config/database";
import { findDuplicateListing } from "@/lib/duplicates";
import { slugify } from "@pawmap/shared/text";
import { sourceId } from "./reference";

type OsmElement = {
  type: "node" | "way" | "relation";
  id: number;
  lat?: number;
  lon?: number;
  center?: { lat: number; lon: number };
  tags: Record<string, string>;
};

function address(t: Record<string, string>) {
  const street = [t["addr:housenumber"], t["addr:street"]].filter(Boolean).join(" ");
  return [t["addr:housename"], street, t["addr:barangay"] && `Brgy. ${t["addr:barangay"]}`, t["addr:city"], t["addr:province"]]
    .filter(Boolean)
    .join(", ") || null;
}

function serviceType(t: Record<string, string>) {
  const name = (t.name ?? "").toLowerCase();
  if (t["operator:type"] === "government" || /\b(city|municipal|provincial)\b.*\bvet/.test(name)) return "government_vet";
  if (/hospital/.test(name)) return "animal_hospital";
  return "vet_clinic";
}

/** Loads OpenStreetMap vets and shelters as unverified listings. */
export async function seedDirectory() {
  const file = path.join(process.cwd(), "data", "raw", "osm-ph-animal-services.json");
  if (!fs.existsSync(file)) {
    console.log("  (skipped: run `npm run data:osm` to download OpenStreetMap listings)");
    return { vets: 0, shelters: 0 };
  }
  const { elements, retrievedAt } = JSON.parse(fs.readFileSync(file, "utf8")) as { elements: OsmElement[]; retrievedAt: string };
  const src = await sourceId("openstreetmap-animal-services");
  const usedSlugs = new Set((await sql<{ slug: string }[]>`SELECT slug FROM vet_services`).map((r) => r.slug));
  let vets = 0;
  let shelters = 0;

  for (const el of elements) {
    const t = el.tags ?? {};
    const lat = el.lat ?? el.center?.lat;
    const lng = el.lon ?? el.center?.lon;
    if (!t.name || lat === undefined || lng === undefined) continue;
    const osmId = `${el.type}/${el.id}`;
    const common = {
      phone: t.phone ?? t["contact:phone"] ?? t.mobile ?? t["contact:mobile"] ?? null,
      email: t.email ?? t["contact:email"] ?? null,
      website: t.website ?? t["contact:website"] ?? null,
      facebook: t["contact:facebook"] ?? t.facebook ?? null,
      hours: t.opening_hours ?? null,
      address: address(t),
      url: `https://www.openstreetmap.org/${osmId}`,
    };

    // OpenStreetMap sometimes maps one place twice (a point and a building outline).
    const table = t.amenity === "animal_shelter" ? "shelters" : "vet_services";
    const listed = await findDuplicateListing(table, { name: t.name, latitude: lat, longitude: lng });
    if (listed) continue;

    if (t.amenity === "animal_shelter") {
      let slug = slugify(t.name) || `shelter-${el.id}`;
      const [exists] = await sql`SELECT 1 FROM shelters WHERE slug = ${slug}`;
      if (exists) slug = `${slug}-${el.id}`;
      const isWildlife = /wildlife/i.test(t.name) || t.animal_shelter === "wildlife";
      await sql`
        INSERT INTO shelters (slug, name, org_type, address, latitude, longitude, phone, email, website, facebook_url,
                              operating_hours, verification_status, source_id, source_record_id, source_url, created_at)
        VALUES (${slug}, ${t.name}, ${isWildlife ? "wildlife_center" : "shelter"}, ${common.address}, ${lat}, ${lng},
                ${common.phone}, ${common.email}, ${common.website}, ${common.facebook}, ${common.hours}, 'pending',
                ${src}, ${osmId}, ${common.url}, ${retrievedAt})
        ON CONFLICT (source_id, source_record_id) DO NOTHING`;
      shelters++;
      continue;
    }

    let slug = slugify(t.name) || `vet-${el.id}`;
    if (usedSlugs.has(slug)) slug = `${slug}-${el.id}`;
    usedSlugs.add(slug);
    const offerings = ["consultation", "vaccination"];
    if (/hospital/i.test(t.name)) offerings.push("surgery", "laboratory");
    if (t["veterinary:speciality"]?.includes("exotic")) offerings.push("exotic_animals");
    const is24 = t.opening_hours === "24/7";
    await sql`
      INSERT INTO vet_services (slug, name, service_type, address, latitude, longitude, phone, email, website, facebook_url,
                                operating_hours, is_24_hours, emergency_services, services_offered, verification_status,
                                source_id, source_record_id, source_url, created_at)
      VALUES (${slug}, ${t.name}, ${serviceType(t)}, ${common.address}, ${lat}, ${lng}, ${common.phone}, ${common.email},
              ${common.website}, ${common.facebook}, ${common.hours}, ${is24}, ${is24 || t.emergency === "yes"},
              ${is24 ? [...offerings, "emergency"] : offerings}, 'pending', ${src}, ${osmId}, ${common.url}, ${retrievedAt})
      ON CONFLICT (source_id, source_record_id) DO NOTHING`;
    vets++;
  }

  // Place every listing in its region / province / city / barangay.
  for (const table of ["vet_services", "shelters"] as const) {
    await sql.unsafe(`
      UPDATE ${table} t SET region_code = l.region_code, province_code = l.province_code,
                            city_code = l.city_code, barangay_code = l.barangay_code
        FROM ${table} t2
        CROSS JOIN LATERAL locate_admin_area(t2.longitude, t2.latitude) l
       WHERE t.id = t2.id AND t.city_code IS NULL AND t.latitude IS NOT NULL`);
  }
  await sql`UPDATE data_sources SET retrieved_at = ${retrievedAt} WHERE id = ${src}`;
  return { vets, shelters };
}
