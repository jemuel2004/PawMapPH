import { z } from "zod";
import { fail } from "@pawmap/shared/action";
import { findDuplicateListing } from "@/lib/duplicates";
import { ORG_TYPE_LABELS } from "@pawmap/shared/constants";
import { sql } from "@/config/database";
import { locateAdminArea } from "@/lib/geo";
import { slugify } from "@pawmap/shared/text";
import { checkbox, enumOf, latitude, longitude, optionalInt, optionalPhone, optionalText, optionalUrl, requiredText } from "@pawmap/shared/validation";

/** Refuses a second listing for the same place (the same name within 200 m). */
export async function duplicateShelterProblem(d: { name: string; latitude: number; longitude: number }, exceptId?: string | null) {
  const other = await findDuplicateListing("shelters", { ...d, exceptId });
  return other
    ? fail(`"${other.name}" is already listed at this location.`, { name: "A shelter with this name is already listed here" })
    : null;
}

export const listOf = (v: unknown) => (Array.isArray(v) ? v.map(String) : typeof v === "string" && v ? [v] : []);

export const listingFields = {
  name: requiredText("Name", 160, 3),
  description: optionalText(2000),
  address: optionalText(300),
  latitude,
  longitude,
  phone: optionalPhone("Phone"),
  email: z.preprocess((v) => (v === "" ? undefined : v), z.string().trim().email("Enter a valid email").optional()).transform((v) => v ?? null),
  website: optionalUrl,
  facebookUrl: optionalUrl,
  operatingHours: optionalText(200),
};

export const shelterSchema = z.object({
  id: z.preprocess((v) => (v === "" ? undefined : v), z.string().uuid().optional()),
  ...listingFields,
  orgType: enumOf(ORG_TYPE_LABELS, "an organization type"),
  services: z.preprocess(listOf, z.array(z.string())),
  animalsAccepted: z.preprocess(listOf, z.array(z.string())),
  capacityTotal: optionalInt("Capacity", 0, 10000),
  acceptsIntake: checkbox,
});

export type ShelterInput = z.infer<typeof shelterSchema>;

export async function uniqueSlug(table: "shelters" | "vet_services", name: string, exceptId?: string | number) {
  let slug = slugify(name) || table;
  const [taken] = await sql.unsafe(`SELECT 1 FROM ${table} WHERE slug = $1 AND id::text <> $2`, [slug, String(exceptId ?? "")]);
  if (taken) slug = `${slug}-${Date.now().toString(36).slice(-4)}`;
  return slug;
}

/**
 * Creates or updates a shelter. Callers authorize first: admins may edit any
 * shelter (new ones are verified immediately); managers only their own (new
 * registrations wait for verification).
 */
export async function writeShelter(d: ShelterInput, actorId: string, verified: boolean) {
  const area = await locateAdminArea(d.latitude, d.longitude);
  if (d.id) {
    await sql`
      UPDATE shelters SET name = ${d.name}, org_type = ${d.orgType}, description = ${d.description}, address = ${d.address},
             latitude = ${d.latitude}, longitude = ${d.longitude}, region_code = ${area.regionCode}, province_code = ${area.provinceCode},
             city_code = ${area.cityCode}, barangay_code = ${area.barangayCode}, phone = ${d.phone}, email = ${d.email},
             website = ${d.website}, facebook_url = ${d.facebookUrl}, operating_hours = ${d.operatingHours}, services = ${d.services},
             animals_accepted = ${d.animalsAccepted}, capacity_total = ${d.capacityTotal}, accepts_intake = ${d.acceptsIntake},
             capacity_available = LEAST(capacity_available, ${d.capacityTotal}), last_confirmed_at = now()
       WHERE id = ${d.id}`;
    return d.id;
  }
  const [row] = await sql<{ id: string }[]>`
    INSERT INTO shelters (slug, name, org_type, description, address, latitude, longitude, region_code, province_code, city_code,
      barangay_code, phone, email, website, facebook_url, operating_hours, services, animals_accepted, capacity_total,
      capacity_available, capacity_updated_at, accepts_intake, verification_status, verified_by, verified_at, created_by, last_confirmed_at)
    VALUES (${await uniqueSlug("shelters", d.name)}, ${d.name}, ${d.orgType}, ${d.description}, ${d.address}, ${d.latitude}, ${d.longitude},
      ${area.regionCode}, ${area.provinceCode}, ${area.cityCode}, ${area.barangayCode}, ${d.phone}, ${d.email}, ${d.website},
      ${d.facebookUrl}, ${d.operatingHours}, ${d.services}, ${d.animalsAccepted}, ${d.capacityTotal}, ${d.capacityTotal}, now(),
      ${d.acceptsIntake}, ${verified ? "verified" : "pending"}, ${verified ? actorId : null},
      ${verified ? new Date() : null}, ${actorId}, now())
    RETURNING id`;
  return row.id;
}
