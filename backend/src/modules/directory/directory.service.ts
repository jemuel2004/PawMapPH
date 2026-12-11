import { z } from "zod";
import { conflict, fail, parseInput, refuse, Refusal, unexpected, type ActionResult } from "@pawmap/shared/action";
import { can } from "@pawmap/shared/permissions";
import { audit } from "@/lib/audit";
import { requirePermission, type SessionUser } from "@/lib/auth";
import { ROLE_LABELS, SERVICE_TYPE_LABELS, VERIFICATION_LABELS, type Role, type VerificationStatus, ORG_TYPE_LABELS } from "@pawmap/shared/constants";
import { sql, takeTurns } from "@/config/database";
import { openCasesProblem } from "@/database/queries/rescuer";
import { locateAdminArea, listProvinces } from "@/lib/geo";
import { notify, shelterManagerIds } from "@/lib/notify";
import { findDuplicateListing } from "@/lib/duplicates";
import { duplicateShelterProblem, listOf, shelterSchema, uniqueSlug, writeShelter } from "@/lib/shelter-write";
import { enumOf, optionalText } from "@pawmap/shared/validation";
import type { ListingCard } from "@pawmap/shared/types";
import { notFound } from "@/utils/http-error";
import { serviceSchema } from "./directory.validation";
import { likePattern, readListParams } from "@pawmap/shared/list-params";

// --- Shelters ----------------------------------------------------------------

export async function saveShelter(input: Record<string, unknown>): Promise<ActionResult> {
  const user = await requirePermission(input.id ? "shelters.edit" : "shelters.create");
  const parsed = parseInput(shelterSchema, input);
  if (!parsed.success) return parsed.result;
  const d = parsed.data;
  // Someone who may not verify shelters can still add one; it then waits for verification.
  const verified = can(user, "shelters.approve");
  try {
    const id = await sql.begin(async (tx) => {
      const duplicate = await duplicateShelterProblem(d, d.id ?? null, tx);
      if (duplicate) throw new Refusal(duplicate);
      return writeShelter(d, user.id, verified, tx);
    });
    await audit({ actor: user, action: d.id ? "shelter.updated" : "shelter.created", entityType: "shelter", entityId: id, summary: `${d.id ? "Updated" : "Registered"} shelter ${d.name}` });
    return d.id
      ? { ok: true, message: "Shelter saved." }
      : { ok: true, message: verified ? `${d.name} registered and verified.` : `${d.name} registered. It still has to be verified.`, redirect: `/admin/shelters/${id}` };
  } catch (err) {
    return unexpected(err, "saveShelter");
  }
}

export async function setShelterVerification(id: string, status: VerificationStatus, reason: string | null): Promise<ActionResult> {
  const user = await requirePermission("shelters.approve");
  const note = reason?.trim() || null;
  if ((status === "rejected" || status === "suspended") && !note) return fail("Add a reason so the shelter's managers know what to fix.");
  const label = VERIFICATION_LABELS[status].toLowerCase();
  const s = await sql.begin(async (tx) => {
    const [s] = await tx<{ id: string; name: string; verification_status: string; verification_note: string | null }[]>`
      SELECT id, name, verification_status, verification_note FROM shelters WHERE id = ${id} FOR UPDATE`;
    if (!s) throw refuse("Shelter not found.");
    if (s.verification_status === status && s.verification_note === note) throw conflict(`${s.name} is already ${label}.`);
    await tx`
      UPDATE shelters SET verification_status = ${status}, verification_note = ${note}, verified_by = ${user.id},
             verified_at = CASE WHEN ${status} = 'verified' THEN now() ELSE verified_at END
       WHERE id = ${s.id}`;
    await notify("shelter.verification", await shelterManagerIds(s.id, null, tx), {
      shelter: s.name, status: label, note: note ?? (status === "verified" ? "Your listings are now public." : ""),
    }, "/shelter/profile", tx);
    return s;
  });
  await audit({ actor: user, action: `shelter.${status}`, entityType: "shelter", entityId: s.id, summary: `Set ${s.name} to ${label}`, details: { note } });
  return { ok: true, message: `${s.name} is now ${label}.` };
}

export async function linkShelterManager(shelterId: string, email: string): Promise<ActionResult> {
  const actor = await requirePermission("shelters.manage");
  const { person, shelter } = await sql.begin(async (tx) => {
    const [shelter] = await tx<{ id: string; name: string }[]>`SELECT id, name FROM shelters WHERE id = ${shelterId}`;
    if (!shelter) throw refuse("Shelter not found.");
    const [person] = await tx<{ id: string; full_name: string; role: Role; shelter_id: string | null }[]>`
      SELECT id, full_name, role, shelter_id FROM users WHERE email = ${email.trim().toLowerCase()} FOR UPDATE`;
    if (!person) throw refuse("No account uses that email. Create the account first under Users.");
    if (person.role === "admin" || person.role === "staff") throw refuse("Administrators and staff can't be shelter managers.");
    if (person.shelter_id === shelter.id) throw conflict(`${person.full_name} already manages ${shelter.name}.`);
    const problem = await openCasesProblem(person.id, person.full_name, tx);
    if (problem) throw refuse(problem);
    await tx`
      UPDATE users SET role = 'shelter_manager', shelter_id = ${shelter.id},
             access_role_id = CASE WHEN role = 'shelter_manager' THEN access_role_id END
       WHERE id = ${person.id}`;
    await notify("account.role_changed", [person.id], { role: `${ROLE_LABELS.shelter_manager} of ${shelter.name}` }, "/shelter", tx);
    return { person, shelter };
  });
  await audit({ actor, action: "shelter.manager_linked", entityType: "shelter", entityId: shelter.id, summary: `Made ${person.full_name} a manager of ${shelter.name}` });
  return { ok: true, message: `${person.full_name} can now manage ${shelter.name}.` };
}

export async function unlinkShelterManager(userId: string): Promise<ActionResult> {
  const actor = await requirePermission("shelters.manage");
  const [u] = await sql<{ full_name: string }[]>`
    UPDATE users SET shelter_id = NULL WHERE id = ${userId} AND role = 'shelter_manager' AND shelter_id IS NOT NULL RETURNING full_name`;
  if (!u) return fail("That account doesn't manage a shelter.", undefined, { code: "conflict" });
  await audit({ actor, action: "shelter.manager_unlinked", entityType: "user", entityId: userId, summary: `Removed ${u.full_name} from their shelter` });
  return { ok: true, message: `${u.full_name} no longer manages this shelter.` };
}

// --- Veterinary and welfare services -------------------------------------------

export async function saveService(input: Record<string, unknown>): Promise<ActionResult> {
  const user = await requirePermission(input.id ? "services.edit" : "services.create");
  const parsed = parseInput(serviceSchema, input);
  if (!parsed.success) return parsed.result;
  const d = parsed.data;
  const verified = can(user, "services.approve");
  try {
    const area = await locateAdminArea(d.latitude, d.longitude);
    const id = await sql.begin(async (tx) => {
      await takeTurns(tx, "service-listing");
      const other = await findDuplicateListing("vet_services", { name: d.name, latitude: d.latitude, longitude: d.longitude, exceptId: d.id }, undefined, tx);
      if (other) throw refuse(`"${other.name}" is already listed at this location.`, { name: "A listing with this name is already here" });
      if (d.id) {
        const saved = await tx`
          UPDATE vet_services SET name = ${d.name}, service_type = ${d.serviceType}, description = ${d.description}, address = ${d.address},
                 latitude = ${d.latitude}, longitude = ${d.longitude}, region_code = ${area.regionCode}, province_code = ${area.provinceCode},
                 city_code = ${area.cityCode}, barangay_code = ${area.barangayCode}, phone = ${d.phone}, email = ${d.email},
                 website = ${d.website}, facebook_url = ${d.facebookUrl}, operating_hours = ${d.operatingHours},
                 is_24_hours = ${d.is24Hours}, emergency_services = ${d.emergency}, services_offered = ${d.servicesOffered},
                 is_active = ${d.isActive}, last_confirmed_at = now()
           WHERE id = ${d.id}`;
        if (!saved.count) throw refuse("Listing not found.");
        return d.id;
      }
      const [src] = await tx<{ id: number }[]>`SELECT id FROM data_sources WHERE slug = 'pawmap-community'`;
      const [row] = await tx<{ id: number }[]>`
        INSERT INTO vet_services (slug, name, service_type, description, address, latitude, longitude, region_code, province_code,
          city_code, barangay_code, phone, email, website, facebook_url, operating_hours, is_24_hours, emergency_services,
          services_offered, is_active, verification_status, verified_by, verified_at, source_id, created_by, last_confirmed_at)
        VALUES (${await uniqueSlug("vet_services", d.name, tx)}, ${d.name}, ${d.serviceType}, ${d.description}, ${d.address}, ${d.latitude},
          ${d.longitude}, ${area.regionCode}, ${area.provinceCode}, ${area.cityCode}, ${area.barangayCode}, ${d.phone}, ${d.email},
          ${d.website}, ${d.facebookUrl}, ${d.operatingHours}, ${d.is24Hours}, ${d.emergency}, ${d.servicesOffered}, ${d.isActive},
          ${verified ? "verified" : "pending"}, ${verified ? user.id : null}, ${verified ? new Date() : null}, ${src?.id ?? null}, ${user.id}, now())
        RETURNING id`;
      return row.id;
    });
    await audit({ actor: user, action: d.id ? "service.updated" : "service.created", entityType: "vet_service", entityId: id, summary: `${d.id ? "Updated" : "Added"} ${SERVICE_TYPE_LABELS[d.serviceType].toLowerCase()} ${d.name}` });
    return d.id
      ? { ok: true, message: "Listing saved." }
      : { ok: true, message: verified ? `${d.name} added.` : `${d.name} added. It still has to be verified.`, redirect: `/admin/services/${id}` };
  } catch (err) {
    return unexpected(err, "saveService");
  }
}

/** Single or bulk verification of veterinary and welfare listings. */
export async function setServiceVerification(input: Record<string, unknown>): Promise<ActionResult> {
  const user = await requirePermission("services.approve");
  const parsed = parseInput(
    z.object({
      ids: z.preprocess(listOf, z.array(z.string().regex(/^\d+$/)).min(1, "Select at least one listing")),
      status: enumOf(VERIFICATION_LABELS),
      note: optionalText(500),
    }),
    input,
  );
  if (!parsed.success) return parsed.result;
  const d = parsed.data;
  if ((d.status === "rejected" || d.status === "suspended") && !d.note && d.ids.length === 1) {
    return fail("Add a short reason for the record.", { note: "A reason is required" });
  }
  const result = await sql`
    UPDATE vet_services SET verification_status = ${d.status}, verification_note = coalesce(${d.note}, verification_note),
           verified_by = ${user.id}, verified_at = CASE WHEN ${d.status} = 'verified' THEN now() ELSE verified_at END,
           last_confirmed_at = CASE WHEN ${d.status} = 'verified' THEN now() ELSE last_confirmed_at END
     WHERE id = ANY(${d.ids}::int[]) AND (verification_status <> ${d.status} OR ${d.note}::text IS DISTINCT FROM verification_note)`;
  if (!result.count) return fail("Nothing changed. These listings are already up to date.", undefined, { code: "conflict" });
  await audit({
    actor: user, action: `service.${d.status}`, entityType: "vet_service", entityId: d.ids.length === 1 ? d.ids[0] : null,
    summary: `Set ${result.count} veterinary listing${result.count === 1 ? "" : "s"} to ${VERIFICATION_LABELS[d.status].toLowerCase()}`,
    details: { ids: d.ids.slice(0, 50), note: d.note },
  });
  return { ok: true, message: `${result.count} listing${result.count === 1 ? "" : "s"} marked ${VERIFICATION_LABELS[d.status].toLowerCase()}.` };
}

/** Data for /(site)/services. */
export async function locator(sp: Record<string, string | undefined>) {
  type ResultRow = {
    id: string; kind: "shelter" | "service"; slug: string; name: string; type_label: string; verified: boolean;
    address: string | null; place: string | null; phone: string | null; hours: string | null; open24: boolean;
    lat: number; lng: number; distance_m: number | null;
  };
  const p = readListParams(sp, { sorts: ["name"] as const, defaultSort: "name", sizes: [20, 50] });
  const tab = p.get("type") === "shelters" ? "shelters" : p.get("type") === "vets" ? "vets" : "";
  const kind = p.get("kind");
  const province = p.get("province");
  const verifiedOnly = p.get("verified") === "1";
  const open24 = p.get("open24") === "1";
  const nearRaw = p.get("near")?.split(",").map(Number);
  const near = nearRaw && nearRaw.length === 2 && nearRaw.every(Number.isFinite) ? { lat: nearRaw[0], lng: nearRaw[1] } : null;
  const pattern = p.q ? likePattern(p.q) : null;

  const point = near ? sql`ST_SetSRID(ST_MakePoint(${near.lng}, ${near.lat}), 4326)::geography` : null;
  const vets = sql`
    SELECT 'v' || v.id AS id, 'service' AS kind, v.slug, v.name, v.service_type AS subtype,
           v.verification_status = 'verified' AS verified, v.address, concat_ws(', ', c.name, pr.name) AS place,
           v.phone, v.operating_hours AS hours, v.is_24_hours AS open24, v.latitude AS lat, v.longitude AS lng,
           ${point ? sql`ST_Distance(v.geom::geography, ${point})` : sql`NULL::float8`} AS distance_m
      FROM vet_services v
      LEFT JOIN cities c ON c.code = v.city_code LEFT JOIN provinces pr ON pr.code = v.province_code
     WHERE v.is_active AND v.verification_status IN ('verified', 'pending')
       ${kind && kind in SERVICE_TYPE_LABELS ? sql`AND v.service_type = ${kind}` : sql``}
       ${province ? sql`AND v.province_code = ${province}` : sql``}
       ${verifiedOnly ? sql`AND v.verification_status = 'verified'` : sql``}
       ${open24 ? sql`AND v.is_24_hours` : sql``}
       ${pattern ? sql`AND (v.name ILIKE ${pattern} OR v.address ILIKE ${pattern} OR c.name ILIKE ${pattern})` : sql``}`;
  const shelters = sql`
    SELECT 's' || s.id AS id, 'shelter' AS kind, s.slug, s.name, s.org_type AS subtype,
           s.verification_status = 'verified' AS verified, s.address, concat_ws(', ', c.name, pr.name) AS place,
           s.phone, s.operating_hours AS hours, false AS open24, s.latitude AS lat, s.longitude AS lng,
           ${point ? sql`ST_Distance(s.geom::geography, ${point})` : sql`NULL::float8`} AS distance_m
      FROM shelters s
      LEFT JOIN cities c ON c.code = s.city_code LEFT JOIN provinces pr ON pr.code = s.province_code
     WHERE s.geom IS NOT NULL AND s.verification_status IN ('verified', 'pending')
       ${kind && kind in ORG_TYPE_LABELS ? sql`AND s.org_type = ${kind}` : sql``}
       ${province ? sql`AND s.province_code = ${province}` : sql``}
       ${verifiedOnly ? sql`AND s.verification_status = 'verified'` : sql``}
       ${open24 ? sql`AND false` : sql``}
       ${pattern ? sql`AND (s.name ILIKE ${pattern} OR s.address ILIKE ${pattern} OR c.name ILIKE ${pattern})` : sql``}`;
  const union = tab === "vets" ? vets : tab === "shelters" ? shelters : sql`${vets} UNION ALL ${shelters}`;

  const [rows, [{ total }], counts, provinces] = await Promise.all([
    sql<(Omit<ResultRow, "type_label"> & { subtype: string })[]>`
      SELECT * FROM (${union}) x
       ORDER BY ${near ? sql`distance_m` : sql`verified DESC, name`}
       LIMIT ${p.size} OFFSET ${p.offset}`,
    sql<{ total: number }[]>`SELECT count(*)::int AS total FROM (${union}) x`,
    sql<{ vets: number; shelters: number }[]>`
      SELECT (SELECT count(*)::int FROM vet_services WHERE is_active AND verification_status IN ('verified', 'pending')) AS vets,
             (SELECT count(*)::int FROM shelters WHERE geom IS NOT NULL AND verification_status IN ('verified', 'pending')) AS shelters`,
    listProvinces(),
  ]);
  const results: ResultRow[] = rows.map((r) => ({
    ...r,
    type_label: r.kind === "shelter" ? ORG_TYPE_LABELS[r.subtype as keyof typeof ORG_TYPE_LABELS] : SERVICE_TYPE_LABELS[r.subtype as keyof typeof SERVICE_TYPE_LABELS],
    distance_m: r.distance_m === null ? null : Number(r.distance_m),
  }));
  return { tab, results, total, counts, provinces };
}

/** Data for /services/shelters/[slug]: the shelter's public profile and its adoption listings. */
export async function shelterBySlug(slug: string) {
  const [s] = await sql<{
    id: string; slug: string; name: string; org_type: string; description: string | null; address: string | null;
    latitude: number | null; longitude: number | null; phone: string | null; email: string | null; website: string | null;
    facebook_url: string | null; operating_hours: string | null; services: string[]; animals_accepted: string[];
    capacity_total: number | null; capacity_available: number | null; capacity_updated_at: Date | null; accepts_intake: boolean;
    verification_status: string; verified_at: Date | null; source_name: string | null; source_license: string | null;
    source_url: string | null; place: string | null;
  }[]>`
    -- Public page: only the columns the directory shows (no internal notes or staff ids).
    SELECT s.id, s.slug, s.name, s.org_type, s.description, s.address, s.latitude, s.longitude, s.phone, s.email,
           s.website, s.facebook_url, s.operating_hours, s.services, s.animals_accepted, s.capacity_total,
           s.capacity_available, s.capacity_updated_at, s.accepts_intake, s.verification_status, s.verified_at,
           s.source_url,
           ds.name AS source_name, ds.license AS source_license, concat_ws(', ', b.name, c.name, p.name) AS place
      FROM shelters s
      LEFT JOIN data_sources ds ON ds.id = s.source_id
      LEFT JOIN barangays b ON b.code = s.barangay_code
      LEFT JOIN cities c ON c.code = s.city_code
      LEFT JOIN provinces p ON p.code = s.province_code
     WHERE s.slug = ${slug} AND s.verification_status IN ('verified', 'pending')`;
  if (!s) throw notFound("Shelter not found");
  const listings = await sql<ListingCard[]>`
    SELECT l.id, a.name, a.animal_type, a.breed, a.sex, a.age_group, l.headline, l.adoption_fee::text,
           ${s.name} AS shelter_name, ${s.slug} AS shelter_slug, NULL AS city_name, l.published_at,
           (SELECT id::text FROM attachments WHERE entity_type = 'shelter_animal' AND entity_id = a.id::text ORDER BY sort_order LIMIT 1) AS photo_id
      FROM adoption_listings l JOIN shelter_animals a ON a.id = l.animal_id
     WHERE l.shelter_id = ${s.id} AND l.status = 'published' AND a.status IN ('available', 'reserved')
     ORDER BY l.published_at DESC LIMIT 8`;
  return { shelter: s, listings };
}

/** Data for /services/vets/[slug]: the service and other services within 10 km. */
export async function serviceBySlug(slug: string) {
  const [v] = await sql<{
    id: number; slug: string; name: string; service_type: string; description: string | null; address: string | null;
    latitude: number; longitude: number; phone: string | null; email: string | null; website: string | null;
    facebook_url: string | null; operating_hours: string | null; is_24_hours: boolean; emergency_services: boolean;
    services_offered: string[]; verification_status: string; verified_at: Date | null; last_confirmed_at: Date | null;
    source_name: string | null; source_license: string | null; source_url: string | null; place: string | null;
  }[]>`
    SELECT v.id, v.slug, v.name, v.service_type, v.description, v.address, v.latitude, v.longitude, v.phone, v.email,
           v.website, v.facebook_url, v.operating_hours, v.is_24_hours, v.emergency_services, v.services_offered,
           v.verification_status, v.verified_at, v.last_confirmed_at, v.source_url,
           ds.name AS source_name, ds.license AS source_license, concat_ws(', ', b.name, c.name, p.name) AS place
      FROM vet_services v
      LEFT JOIN data_sources ds ON ds.id = v.source_id
      LEFT JOIN barangays b ON b.code = v.barangay_code
      LEFT JOIN cities c ON c.code = v.city_code
      LEFT JOIN provinces p ON p.code = v.province_code
     WHERE v.slug = ${slug} AND v.is_active AND v.verification_status IN ('verified', 'pending')`;
  if (!v) throw notFound("Service not found");
  const nearby = await sql<{ slug: string; name: string; service_type: string; distance_km: number }[]>`
    SELECT o.slug, o.name, o.service_type,
           round((ST_Distance(o.geom::geography, v.geom::geography) / 1000)::numeric, 1)::float AS distance_km
      FROM vet_services o, (SELECT geom FROM vet_services WHERE id = ${v.id}) v
     WHERE o.id <> ${v.id} AND o.is_active AND o.verification_status IN ('verified', 'pending')
       AND ST_DWithin(o.geom::geography, v.geom::geography, 10000)
     ORDER BY o.geom <-> v.geom LIMIT 5`;
  return { service: v, nearby };
}

/** Data for /admin/shelters. */
export async function adminShelters(sp: Record<string, string | undefined>) {
  const p = readListParams(sp, { sorts: ["name"] as const, defaultSort: "name", defaultDir: "asc" });
  const status = p.get("status");
  const type = p.get("type");
  const province = p.get("province");
  const pattern = p.q ? likePattern(p.q) : null;
  const where = sql`TRUE
    ${status ? sql`AND s.verification_status = ${status}` : sql``}
    ${type && type in ORG_TYPE_LABELS ? sql`AND s.org_type = ${type}` : sql``}
    ${province ? sql`AND s.province_code = ${province}` : sql``}
    ${pattern ? sql`AND (s.name ILIKE ${pattern} OR s.address ILIKE ${pattern})` : sql``}`;
  const [rows, [{ total }], counts, provinces] = await Promise.all([
    sql<{ id: string; name: string; org_type: string; verification_status: string; place: string | null; capacity_total: number | null; capacity_available: number | null; in_care: number; managers: number; source: string | null }[]>`
      SELECT s.id, s.name, s.org_type, s.verification_status, concat_ws(', ', c.name, pr.name) AS place, s.capacity_total, s.capacity_available,
             (SELECT count(*)::int FROM shelter_animals a WHERE a.shelter_id = s.id AND a.status IN ('in_care', 'available', 'reserved')) AS in_care,
             (SELECT count(*)::int FROM users u WHERE u.shelter_id = s.id) AS managers, ds.name AS source
        FROM shelters s LEFT JOIN cities c ON c.code = s.city_code LEFT JOIN provinces pr ON pr.code = s.province_code
        LEFT JOIN data_sources ds ON ds.id = s.source_id
       WHERE ${where} ORDER BY s.name ${p.dir === "desc" ? sql`DESC` : sql`ASC`} LIMIT ${p.size} OFFSET ${p.offset}`,
    sql<{ total: number }[]>`SELECT count(*)::int AS total FROM shelters s WHERE ${where}`,
    sql<{ verification_status: string; n: number }[]>`SELECT verification_status, count(*)::int AS n FROM shelters GROUP BY 1`,
    listProvinces(),
  ]);
  return { rows, total, counts, provinces };
}

/** Data for /admin/shelters/[id]. The managers' email addresses are for people who can change them. */
export async function adminShelter(id: string, user: SessionUser) {
  type ShelterFormValues = { [key: string]: unknown };
  const [s] = await sql<(ShelterFormValues & { id: string; slug: string; name: string; verification_status: VerificationStatus; verification_note: string | null; verified_at: Date | null; created_at: Date; source_name: string | null; source_url: string | null })[]>`
    SELECT s.*, ds.name AS source_name FROM shelters s LEFT JOIN data_sources ds ON ds.id = s.source_id WHERE s.id = ${id}`;
  if (!s) throw notFound();
  const [managers, [stats]] = await Promise.all([
    sql<{ id: string; full_name: string; email: string | null; last_login_at: Date | null }[]>`
      SELECT id, full_name, CASE WHEN ${can(user, "shelters.manage", "users.view")} THEN email::text END AS email, last_login_at
        FROM users WHERE shelter_id = ${id} ORDER BY full_name`,
    sql<{ in_care: number; listed: number; adoptions: number; apps_open: number; rescued_in: number }[]>`
      SELECT (SELECT count(*)::int FROM shelter_animals WHERE shelter_id = ${id} AND status IN ('in_care', 'available', 'reserved')) AS in_care,
             (SELECT count(*)::int FROM adoption_listings WHERE shelter_id = ${id} AND status = 'published') AS listed,
             (SELECT count(*)::int FROM adoptions WHERE shelter_id = ${id}) AS adoptions,
             (SELECT count(*)::int FROM adoption_applications WHERE shelter_id = ${id} AND status IN ('submitted', 'under_review', 'interview')) AS apps_open,
             (SELECT count(*)::int FROM rescue_reports WHERE outcome_shelter_id = ${id}) AS rescued_in`,
  ]);
  return { s, managers, stats };
}

/** Data for /admin/services. */
export async function adminServices(sp: Record<string, string | undefined>) {
  const p = readListParams(sp, { sorts: ["name"] as const, defaultSort: "name", defaultDir: "asc", sizes: [50, 100] });
  const status = p.get("status");
  const type = p.get("type");
  const province = p.get("province");
  const active = p.get("active");
  const pattern = p.q ? likePattern(p.q) : null;
  const where = sql`TRUE
    ${status ? sql`AND v.verification_status = ${status}` : sql``}
    ${type && type in SERVICE_TYPE_LABELS ? sql`AND v.service_type = ${type}` : sql``}
    ${province ? sql`AND v.province_code = ${province}` : sql``}
    ${active === "no" ? sql`AND NOT v.is_active` : sql``}
    ${pattern ? sql`AND (v.name ILIKE ${pattern} OR v.address ILIKE ${pattern})` : sql``}`;
  const [rows, [{ total }], counts, provinces] = await Promise.all([
    sql<{ id: number; name: string; service_type: string; verification_status: string; place: string | null; phone: string | null; is_active: boolean; is_24_hours: boolean; last_confirmed_at: Date | null }[]>`
      SELECT v.id, v.name, v.service_type, v.verification_status, concat_ws(', ', c.name, pr.name) AS place, v.phone, v.is_active,
             v.is_24_hours, v.last_confirmed_at
        FROM vet_services v LEFT JOIN cities c ON c.code = v.city_code LEFT JOIN provinces pr ON pr.code = v.province_code
       WHERE ${where} ORDER BY v.name LIMIT ${p.size} OFFSET ${p.offset}`,
    sql<{ total: number }[]>`SELECT count(*)::int AS total FROM vet_services v WHERE ${where}`,
    sql<{ verification_status: string; n: number }[]>`SELECT verification_status, count(*)::int AS n FROM vet_services GROUP BY 1`,
    listProvinces(),
  ]);
  return { rows, total, counts, provinces };
}

/** Data for /admin/services/[id]. */
export async function adminService(id: number, user: SessionUser) {
  type ServiceFormValues = { [key: string]: unknown };
  const [v] = await sql<(ServiceFormValues & { id: number; slug: string; name: string; verification_status: string; verification_note: string | null; verified_at: Date | null; created_at: Date; source_name: string | null; source_url: string | null; source_record_id: string | null; last_confirmed_at: Date | null })[]>`
    SELECT v.*, ds.name AS source_name FROM vet_services v LEFT JOIN data_sources ds ON ds.id = v.source_id WHERE v.id = ${id}`;
  if (!v) throw notFound();
  const feedback = await sql<{ id: number; reference_code: string; issue_type: string; message: string; status: string; created_at: Date }[]>`
    SELECT id, reference_code, issue_type, message, status, created_at FROM feedback_reports
     WHERE ${can(user, "feedback.view")} AND target_type = 'vet_service' AND target_id = ${id} ORDER BY created_at DESC`;
  return { v, feedback };
}
