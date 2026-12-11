import { conflict, fail, parseInput, refuse, unexpected, type ActionResult } from "@pawmap/shared/action";
import { audit } from "@/lib/audit";
import { requirePermission, requireUser, type SessionUser } from "@/lib/auth";
import { APPLICATION_STATUS_LABELS, LISTING_STATUS_LABELS, type ApplicationStatus, AGE_GROUP_LABELS, PET_TYPES, SEX_LABELS, SIZE_LABELS } from "@pawmap/shared/constants";
import { sql, type Tx } from "@/config/database";
import { getListing } from "@/database/queries/adoption";
import { notFound } from "@/utils/http-error";
import { notify, shelterManagerIds } from "@/lib/notify";
import { releaseReservation } from "@/lib/shelter-write";
import { applicationSchema } from "./adoption.validation";
import { likePattern, readListParams } from "@pawmap/shared/list-params";
import { uuid } from "@pawmap/shared/validation";
import type { ListingCard as Listing } from "@pawmap/shared/types";

/** A listing and its animal, held until the transaction ends (the animal first, as in the shelter's own tools). */
async function holdListing(tx: Tx, id: number) {
  await tx`SELECT 1 FROM shelter_animals WHERE id = (SELECT animal_id FROM adoption_listings WHERE id = ${id}) FOR UPDATE`;
  const [listing] = await tx<{ id: number; animal_id: number; shelter_id: string; status: string; animal_name: string; animal_status: string }[]>`
    SELECT l.id, l.animal_id, l.shelter_id, l.status, a.name AS animal_name, a.status AS animal_status
      FROM adoption_listings l JOIN shelter_animals a ON a.id = l.animal_id WHERE l.id = ${id}`;
  return listing ?? null;
}

export async function submitApplication(input: Record<string, unknown>): Promise<ActionResult> {
  const user = await requirePermission("adopting.create");
  const parsed = parseInput(applicationSchema, input);
  if (!parsed.success) return parsed.result;
  const d = parsed.data;
  try {
    const { app, listing } = await sql.begin(async (tx) => {
      const listing = await holdListing(tx, d.listingId);
      if (!listing || listing.status !== "published" || !["available", "reserved"].includes(listing.animal_status)) {
        throw conflict("This animal is no longer accepting applications.");
      }
      const [existing] = await tx`
        SELECT 1 FROM adoption_applications WHERE listing_id = ${listing.id} AND applicant_id = ${user.id}
           AND status NOT IN ('withdrawn', 'rejected')`;
      if (existing) throw conflict("You already have an application for this animal. You can follow it in your account.");

      const [app] = await tx<{ id: number; reference_code: string }[]>`
        INSERT INTO adoption_applications (listing_id, animal_id, shelter_id, applicant_id, phone, address, city_code, home_type,
          home_ownership, has_yard, household_size, has_children, other_pets, pet_experience, hours_alone, reason)
        VALUES (${listing.id}, ${listing.animal_id}, ${listing.shelter_id}, ${user.id}, ${d.phone}, ${d.address}, ${d.cityCode},
          ${d.homeType}, ${d.homeOwnership}, ${d.hasYard}, ${d.householdSize}, ${d.hasChildren}, ${d.otherPets},
          ${d.petExperience}, ${d.hoursAlone}, ${d.reason})
        RETURNING id, reference_code`;
      await notify("adoption.application_received", await shelterManagerIds(listing.shelter_id, "shelter_applications.view", tx), {
        animal: listing.animal_name, applicant: user.fullName, ref: app.reference_code,
      }, `/shelter/applications/${app.id}`, tx);
      return { app, listing };
    });
    await audit({ actor: user, action: "adoption.applied", entityType: "adoption_application", entityId: app.id, summary: `Applied to adopt ${listing.animal_name} (${app.reference_code})` });
    return {
      ok: true,
      message: `Application ${app.reference_code} sent. The shelter usually responds within a few days.`,
      redirect: "/account/applications",
    };
  } catch (err) {
    return unexpected(err, "submitApplication");
  }
}

/** Moderation of a shelter's listing (e.g. a policy problem). */
export async function adminSetListingStatus(id: number, status: "published" | "paused" | "closed", reason: string): Promise<ActionResult> {
  const moderator = await requirePermission("adoptions.approve");
  if (status !== "published" && !reason.trim()) return fail("Give the shelter a reason.");
  const l = await sql.begin(async (tx) => {
    const l = await holdListing(tx, id);
    if (!l) throw refuse("Listing not found.");
    if (l.status === status) throw conflict(`The listing for ${l.animal_name} is already ${status}.`);
    if (status === "published" && !["in_care", "available", "reserved"].includes(l.animal_status)) {
      throw conflict(`${l.animal_name} is no longer in the shelter's care, so the listing can't be published.`);
    }
    await tx`
      UPDATE adoption_listings SET status = ${status},
             closed_at = CASE WHEN ${status} = 'closed' THEN now() WHEN ${status} = 'published' THEN NULL ELSE closed_at END,
             published_at = CASE WHEN ${status} = 'published' THEN coalesce(published_at, now()) ELSE published_at END
       WHERE id = ${l.id}`;
    if (status === "published" && l.animal_status === "in_care") await tx`UPDATE shelter_animals SET status = 'available' WHERE id = ${l.animal_id}`;
    await notify("shelter.verification", await shelterManagerIds(l.shelter_id, null, tx), {
      shelter: `The listing for ${l.animal_name}`, status: status === "published" ? "published again" : status, note: reason.trim(),
    }, "/shelter/listings", tx);
    return l;
  });
  await audit({ actor: moderator, action: `listing.${status}`, entityType: "adoption_listing", entityId: l.id, summary: `Set the listing for ${l.animal_name} to ${status}`, details: { reason } });
  return { ok: true, message: `Listing for ${l.animal_name} is now ${status}.` };
}

export async function withdrawApplication(id: number): Promise<ActionResult> {
  const user = await requireUser();
  const app = await sql.begin(async (tx) => {
    const [ref] = await tx<{ animal_id: number }[]>`SELECT animal_id FROM adoption_applications WHERE id = ${id} AND applicant_id = ${user.id}`;
    if (!ref) throw refuse("Application not found.");
    await tx`SELECT 1 FROM shelter_animals WHERE id = ${ref.animal_id} FOR UPDATE`;
    const [app] = await tx<{ id: number; status: ApplicationStatus; animal_id: number; shelter_id: string; reference_code: string; animal_name: string }[]>`
      SELECT a.id, a.status, a.animal_id, a.shelter_id, a.reference_code, sa.name AS animal_name
        FROM adoption_applications a JOIN shelter_animals sa ON sa.id = a.animal_id WHERE a.id = ${id}`;
    if (!["submitted", "under_review", "interview", "approved"].includes(app.status)) {
      throw conflict(`This application is already ${APPLICATION_STATUS_LABELS[app.status].toLowerCase()}.`);
    }
    await tx`UPDATE adoption_applications SET status = 'withdrawn', decided_at = now() WHERE id = ${app.id}`;
    if (app.status === "approved") await releaseReservation(tx, app.animal_id);
    await notify("adoption.application_status", await shelterManagerIds(app.shelter_id, "shelter_applications.view", tx), {
      animal: app.animal_name, status: "withdrawn by the applicant", note: app.reference_code,
    }, `/shelter/applications/${app.id}`, tx);
    return app;
  });
  await audit({ actor: user, action: "adoption.withdrawn", entityType: "adoption_application", entityId: app.id, summary: `Withdrew application ${app.reference_code}` });
  return { ok: true, message: "Application withdrawn." };
}

/**
 * Data for /adopt/[id] and its apply page: the listing (published or closed
 * only) and the viewer's latest application for it, if any.
 */
export async function listingById(id: number, user: SessionUser | null) {
  const listing = await getListing(id);
  if (!listing || (listing.status !== "published" && listing.status !== "closed")) throw notFound("Listing not found");
  const [existing] = user
    ? await sql<{ id: number; status: string; reference_code: string }[]>`
        SELECT id, status, reference_code FROM adoption_applications
         WHERE listing_id = ${listing.id} AND applicant_id = ${user.id} ORDER BY created_at DESC LIMIT 1`
    : [];
  return { listing, existing: existing ?? null };
}

/** Data for /(site)/adopt. */
export async function listings(sp: Record<string, string | undefined>) {
  const p = readListParams(sp, { sorts: ["newest", "fee"] as const, defaultSort: "newest", sizes: [24, 48] });
  const type = p.get("type");
  const sex = p.get("sex");
  const age = p.get("age");
  const size = p.get("size");
  const province = p.get("province");
  const goodWith = p.get("goodwith");
  const pattern = p.q ? likePattern(p.q) : null;

  const where = sql`
    l.status = 'published' AND s.verification_status = 'verified' AND a.status IN ('available', 'reserved')
    ${type && type in PET_TYPES ? sql`AND a.animal_type = ${type}` : sql``}
    ${sex && sex in SEX_LABELS ? sql`AND a.sex = ${sex}` : sql``}
    ${age && age in AGE_GROUP_LABELS ? sql`AND a.age_group = ${age}` : sql``}
    ${size && size in SIZE_LABELS ? sql`AND a.size = ${size}` : sql``}
    ${province ? sql`AND s.province_code = ${province}` : sql``}
    ${goodWith === "kids" ? sql`AND a.good_with_kids` : goodWith === "dogs" ? sql`AND a.good_with_dogs` : goodWith === "cats" ? sql`AND a.good_with_cats` : sql``}
    ${pattern ? sql`AND (a.name ILIKE ${pattern} OR a.breed ILIKE ${pattern} OR l.headline ILIKE ${pattern})` : sql``}`;

  const [rows, [{ total }], provinces] = await Promise.all([
    sql<Listing[]>`
      SELECT l.id, a.name, a.animal_type, a.breed, a.sex, a.age_group, l.headline, l.adoption_fee::text,
             s.name AS shelter_name, s.slug AS shelter_slug, c.name AS city_name, l.published_at,
             (SELECT id::text FROM attachments WHERE entity_type = 'shelter_animal' AND entity_id = a.id::text ORDER BY sort_order LIMIT 1) AS photo_id
        FROM adoption_listings l
        JOIN shelter_animals a ON a.id = l.animal_id
        JOIN shelters s ON s.id = l.shelter_id
        LEFT JOIN cities c ON c.code = s.city_code
       WHERE ${where}
       ORDER BY ${p.sort === "fee" ? sql`l.adoption_fee ASC, l.published_at DESC` : sql`l.featured DESC, l.published_at DESC`}
       LIMIT ${p.size} OFFSET ${p.offset}`,
    sql<{ total: number }[]>`
      SELECT count(*)::int AS total FROM adoption_listings l
        JOIN shelter_animals a ON a.id = l.animal_id JOIN shelters s ON s.id = l.shelter_id WHERE ${where}`,
    sql<{ code: string; name: string }[]>`
      SELECT DISTINCT p.code, p.name FROM shelters s JOIN provinces p ON p.code = s.province_code
       WHERE s.verification_status = 'verified' ORDER BY p.name`,
  ]);
  return { rows, total, provinces };
}

/** Data for /admin/adoptions: KPIs, shelter filter options and one page of listings or applications. */
export async function adminOverview(sp: Record<string, string | undefined>) {
  const p = readListParams(sp, { sorts: ["created"] as const, defaultSort: "created" });
  const tab = p.get("tab") === "applications" ? "applications" : "listings";
  const shelter = uuid.safeParse(p.get("shelter")).data ?? null;
  const status = p.get("status");
  const [[k], shelters] = await Promise.all([
    sql<{ published: number; pending_apps: number; stale: number; adopted_30: number; avg_days: number | null }[]>`
      SELECT (SELECT count(*)::int FROM adoption_listings WHERE status = 'published') AS published,
             (SELECT count(*)::int FROM adoption_applications WHERE status IN ('submitted', 'under_review', 'interview')) AS pending_apps,
             (SELECT count(*)::int FROM adoption_applications WHERE status = 'submitted' AND created_at < now() - interval '7 days') AS stale,
             (SELECT count(*)::int FROM adoptions WHERE adopted_on > current_date - 30) AS adopted_30,
             (SELECT round(avg(a.adopted_on - l.published_at::date))::int FROM adoptions a JOIN adoption_applications ap ON ap.id = a.application_id
                JOIN adoption_listings l ON l.id = ap.listing_id) AS avg_days`,
    sql<{ id: string; name: string }[]>`SELECT id, name FROM shelters WHERE id IN (SELECT shelter_id FROM adoption_listings) ORDER BY name`,
  ]);
  if (tab === "listings") {
    const where = sql`TRUE ${shelter ? sql`AND l.shelter_id = ${shelter}` : sql``} ${status && status in LISTING_STATUS_LABELS ? sql`AND l.status = ${status}` : sql``}`;
    const [rows, [c]] = await Promise.all([
      sql<{ id: number; name: string; animal_type: string; shelter: string; status: string; adoption_fee: string; published_at: Date | null; applications: number }[]>`
        SELECT l.id, a.name, a.animal_type, s.name AS shelter, l.status, l.adoption_fee::text, l.published_at,
               (SELECT count(*)::int FROM adoption_applications ap WHERE ap.listing_id = l.id) AS applications
          FROM adoption_listings l JOIN shelter_animals a ON a.id = l.animal_id JOIN shelters s ON s.id = l.shelter_id
         WHERE ${where} ORDER BY (l.status = 'published') DESC, l.published_at DESC NULLS LAST LIMIT ${p.size} OFFSET ${p.offset}`,
      sql<{ total: number }[]>`SELECT count(*)::int AS total FROM adoption_listings l WHERE ${where}`,
    ]);
    return { k, shelters, total: c.total, listings: rows, applications: [] };
  }
  const where = sql`TRUE ${shelter ? sql`AND ap.shelter_id = ${shelter}` : sql``} ${status && status in APPLICATION_STATUS_LABELS ? sql`AND ap.status = ${status}` : sql``}`;
  const [rows, [c]] = await Promise.all([
    sql<{ id: number; reference_code: string; applicant: string; animal: string; shelter: string; status: string; created_at: Date; updated_at: Date; stale: boolean }[]>`
      SELECT ap.id, ap.reference_code, u.full_name AS applicant, a.name AS animal, s.name AS shelter, ap.status, ap.created_at, ap.updated_at,
             (ap.status = 'submitted' AND ap.created_at < now() - interval '7 days') AS stale
        FROM adoption_applications ap JOIN users u ON u.id = ap.applicant_id JOIN shelter_animals a ON a.id = ap.animal_id
        JOIN shelters s ON s.id = ap.shelter_id
       WHERE ${where} ORDER BY ap.created_at DESC LIMIT ${p.size} OFFSET ${p.offset}`,
    sql<{ total: number }[]>`SELECT count(*)::int AS total FROM adoption_applications ap WHERE ${where}`,
  ]);
  return { k, shelters, total: c.total, listings: [], applications: rows };
}
