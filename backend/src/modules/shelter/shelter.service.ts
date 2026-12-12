import { z } from "zod";
import { conflict, fail, parseInput, refuse, unexpected, type ActionResult } from "@pawmap/shared/action";
import { can } from "@pawmap/shared/permissions";
import { deleteFiles, listAttachments, syncAttachments } from "@/lib/attachments";
import { audit } from "@/lib/audit";
import { requirePermission, requireShelterManager, type SessionUser } from "@/lib/auth";
import { APPLICATION_STATUS_LABELS, FOLLOWUP_METHOD_LABELS, INTAKE_TYPE_LABELS, WELLBEING_LABELS, type ApplicationStatus, CONDITION_LABELS, SHELTER_ANIMAL_TYPES } from "@pawmap/shared/constants";
import { sql, takeTurns, type Tx } from "@/config/database";
import { notify } from "@/lib/notify";
import { duplicateShelterProblem, releaseReservation, shelterSchema, writeShelter } from "@/lib/shelter-write";
import { checkbox, enumOf, intField, optionalText, pastDate } from "@pawmap/shared/validation";
import { animalSchema, listingSchema, adoptionSchema } from "./shelter.validation";
import { animalPhotoSql, getManagedShelter, IN_CARE, type AnimalRow } from "@/database/queries/shelter";
import { contains } from "@/lib/search";
import { readListParams } from "@pawmap/shared/list-params";
import { notFound } from "@/utils/http-error";

const STILL_HERE = ["in_care", "available", "reserved"];
const OPEN_APPLICATIONS = ["submitted", "under_review", "interview", "approved"];

/**
 * An animal of this shelter, held until the transaction ends. Its listing, applications and
 * adoption all depend on it, so every change to them starts here: two people working on the
 * same animal take turns, and the second one sees what the first one did.
 */
async function holdAnimal(tx: Tx, animalId: number, shelterId: string) {
  const [animal] = await tx<{ id: number; name: string; status: string }[]>`
    SELECT id, name, status FROM shelter_animals WHERE id = ${animalId} AND shelter_id = ${shelterId} FOR UPDATE`;
  if (!animal) throw refuse("This animal isn't in your shelter.");
  return animal;
}

/** Closes the applications still open for an animal that has left, and tells the applicants. */
async function closeApplications(tx: Tx, animal: { id: number; name: string }, reason: string, exceptId: number | null = null) {
  const closed = await tx<{ applicant_id: string; reference_code: string }[]>`
    UPDATE adoption_applications SET status = 'rejected', status_note = ${reason}, decided_at = now()
     WHERE animal_id = ${animal.id} AND id IS DISTINCT FROM ${exceptId} AND status = ANY(${OPEN_APPLICATIONS})
    RETURNING applicant_id, reference_code`;
  for (const a of closed) {
    await notify("adoption.application_status", [a.applicant_id], { animal: animal.name, status: "not approved", note: reason, ref: a.reference_code }, "/account/applications", tx);
  }
  return closed.length;
}

/** Available spaces follow the animal records: total capacity minus animals in care. */
async function syncCapacity(shelterId: string, db: Tx) {
  await db`
    UPDATE shelters s SET capacity_available = GREATEST(s.capacity_total - (
             SELECT count(*) FROM shelter_animals a WHERE a.shelter_id = s.id AND a.status = ANY(${STILL_HERE})), 0),
           capacity_updated_at = now()
     WHERE s.id = ${shelterId} AND s.capacity_total IS NOT NULL`;
}

// --- Shelter registration and profile -----------------------------------------

export async function registerShelter(input: Record<string, unknown>): Promise<ActionResult> {
  const user = await requirePermission("shelter.edit");
  if (user.shelterId) return fail("Your account already manages a shelter.");
  const parsed = parseInput(shelterSchema, input);
  if (!parsed.success) return parsed.result;
  try {
    const id = await sql.begin(async (tx) => {
      const [me] = await tx<{ shelter_id: string | null }[]>`SELECT shelter_id FROM users WHERE id = ${user.id} FOR UPDATE`;
      if (me.shelter_id) throw conflict("Your account already manages a shelter.");
      const duplicate = await duplicateShelterProblem(parsed.data, null, tx);
      if (duplicate) {
        throw refuse("This shelter is already listed on PawMap. Ask an administrator to link your account to it instead of registering it again.", duplicate.fieldErrors);
      }
      const id = await writeShelter({ ...parsed.data, id: undefined }, user.id, false, tx);
      await tx`UPDATE users SET shelter_id = ${id} WHERE id = ${user.id}`;
      return id;
    });
    // Pending shelters appear in the administrators' verification queue.
    await audit({ actor: user, action: "shelter.registered", entityType: "shelter", entityId: id, summary: `Registered shelter "${parsed.data.name}" for verification` });
    return { ok: true, message: "Shelter registered. An administrator will verify it, usually within two working days.", redirect: "/shelter" };
  } catch (err) {
    return unexpected(err, "registerShelter");
  }
}

export async function updateShelterProfile(input: Record<string, unknown>): Promise<ActionResult> {
  const user = await requireShelterManager("shelter.edit");
  const parsed = parseInput(shelterSchema, input);
  if (!parsed.success) return parsed.result;
  try {
    await sql.begin(async (tx) => {
      await writeShelter({ ...parsed.data, id: user.shelterId }, user.id, false, tx);
      await syncCapacity(user.shelterId, tx);
    });
    await audit({ actor: user, action: "shelter.updated", entityType: "shelter", entityId: user.shelterId, summary: `Updated the profile of "${parsed.data.name}"` });
    return { ok: true, message: "Shelter profile saved." };
  } catch (err) {
    return unexpected(err, "updateShelterProfile");
  }
}

export async function updateCapacity(input: Record<string, unknown>): Promise<ActionResult> {
  const user = await requireShelterManager("shelter.edit");
  const parsed = parseInput(z.object({ capacityTotal: intField("Total spaces", 0, 10000), acceptsIntake: checkbox }), input);
  if (!parsed.success) return parsed.result;
  const d = parsed.data;
  await sql.begin(async (tx) => {
    await tx`UPDATE shelters SET capacity_total = ${d.capacityTotal}, accepts_intake = ${d.acceptsIntake} WHERE id = ${user.shelterId}`;
    await syncCapacity(user.shelterId, tx);
  });
  await audit({ actor: user, action: "shelter.capacity", entityType: "shelter", entityId: user.shelterId, summary: `Set capacity to ${d.capacityTotal} spaces, ${d.acceptsIntake ? "accepting" : "not accepting"} new animals` });
  return { ok: true, message: "Capacity updated. Rescuers see it when choosing a shelter." };
}

// --- Animals ------------------------------------------------------------------

export async function saveAnimal(input: Record<string, unknown>): Promise<ActionResult<{ id: number }>> {
  const user = await requireShelterManager(input.id ? "shelter_animals.edit" : "shelter_animals.create");
  const parsed = parseInput(animalSchema, input);
  if (!parsed.success) return parsed.result;
  const d = parsed.data;
  let rescueId: number | null = null;
  if (d.rescueRef) {
    const [r] = await sql<{ id: number }[]>`SELECT id FROM rescue_reports WHERE upper(reference_code) = upper(${d.rescueRef.trim()})`;
    if (!r) return fail("No rescue report has that reference code.", { rescueRef: "Check the code, e.g. RR-26-00012" });
    rescueId = r.id;
  }
  try {
    const { id, unused } = await sql.begin(async (tx) => {
      let animalId = d.id;
      if (animalId) {
        await holdAnimal(tx, animalId, user.shelterId);
        await tx`
          UPDATE shelter_animals SET name = ${d.name}, code = ${d.code}, animal_type = ${d.animalType}, breed = ${d.breed}, sex = ${d.sex},
                 age_group = ${d.ageGroup}, estimated_birth = ${d.estimatedBirth}, size = ${d.size ?? null}, color = ${d.color},
                 weight_kg = ${d.weightKg ?? null}, intake_date = ${d.intakeDate}, intake_type = ${d.intakeType}, intake_notes = ${d.intakeNotes},
                 rescue_report_id = ${rescueId}, condition = ${d.condition}, medical_notes = ${d.medicalNotes}, vaccinated = ${d.vaccinated},
                 neutered = ${d.neutered}, dewormed = ${d.dewormed}, microchip_id = ${d.microchipId}, temperament = ${d.temperament},
                 good_with_kids = ${d.goodWithKids}, good_with_dogs = ${d.goodWithDogs}, good_with_cats = ${d.goodWithCats}
           WHERE id = ${animalId}`;
      } else {
        // A form sent twice in a row would record the same animal twice.
        await takeTurns(tx, `shelter-intake:${user.shelterId}`);
        const [same] = await tx`
          SELECT 1 FROM shelter_animals
           WHERE shelter_id = ${user.shelterId} AND lower(name) = lower(${d.name}) AND animal_type = ${d.animalType}
             AND intake_date = ${d.intakeDate} AND code IS NOT DISTINCT FROM ${d.code} AND created_at > now() - interval '2 minutes'`;
        if (same) throw refuse(`${d.name} was just added to your animals. Open the animal list to change the record.`);
        const [row] = await tx<{ id: number }[]>`
          INSERT INTO shelter_animals (shelter_id, code, name, animal_type, breed, sex, age_group, estimated_birth, size, color, weight_kg,
            intake_date, intake_type, intake_notes, rescue_report_id, condition, medical_notes, vaccinated, neutered, dewormed,
            microchip_id, temperament, good_with_kids, good_with_dogs, good_with_cats, status, created_by)
          VALUES (${user.shelterId}, ${d.code}, ${d.name}, ${d.animalType}, ${d.breed}, ${d.sex}, ${d.ageGroup}, ${d.estimatedBirth},
            ${d.size ?? null}, ${d.color}, ${d.weightKg ?? null}, ${d.intakeDate}, ${d.intakeType}, ${d.intakeNotes}, ${rescueId},
            ${d.condition}, ${d.medicalNotes}, ${d.vaccinated}, ${d.neutered}, ${d.dewormed}, ${d.microchipId}, ${d.temperament},
            ${d.goodWithKids}, ${d.goodWithDogs}, ${d.goodWithCats}, 'in_care', ${user.id})
          RETURNING id`;
        animalId = row.id;
      }
      const unused = await syncAttachments(d.photoIds, "shelter_animal", animalId, user.id, tx);
      await syncCapacity(user.shelterId, tx);
      return { id: animalId, unused };
    });
    await deleteFiles(unused);
    await audit({ actor: user, action: d.id ? "intake.updated" : "intake.created", entityType: "shelter_animal", entityId: id, summary: d.id ? `Updated the record of ${d.name}` : `Recorded the intake of ${d.name} (${INTAKE_TYPE_LABELS[d.intakeType].toLowerCase()})` });
    return d.id
      ? { ok: true, message: `${d.name}'s record saved.`, data: { id } }
      : { ok: true, message: `${d.name} added to your animals.`, data: { id }, redirect: `/shelter/animals/${id}` };
  } catch (err) {
    return unexpected(err, "saveAnimal");
  }
}

const OUTCOME_STATUSES = { in_care: "In care", transferred: "Transferred", returned_to_owner: "Returned to owner", deceased: "Deceased" } as const;

/** Status changes other than adoption (which goes through an adoption record). */
export async function setAnimalStatus(input: Record<string, unknown>): Promise<ActionResult> {
  const user = await requireShelterManager("shelter_animals.edit");
  const parsed = parseInput(
    z.object({ animalId: z.coerce.number().int().positive(), status: enumOf(OUTCOME_STATUSES, "a status"), date: pastDate("Date"), note: optionalText(500) }),
    input,
  );
  if (!parsed.success) return parsed.result;
  const d = parsed.data;
  const leaving = d.status !== "in_care";
  const a = await sql.begin(async (tx) => {
    const a = await holdAnimal(tx, d.animalId, user.shelterId);
    if (a.status === d.status) throw conflict(`${a.name} is already ${OUTCOME_STATUSES[d.status].toLowerCase()}.`);
    await tx`
      UPDATE shelter_animals SET status = ${d.status}, outcome_date = ${leaving ? d.date : null},
             intake_notes = CASE WHEN ${d.note ?? null}::text IS NULL THEN intake_notes
                                 ELSE concat_ws(E'\n', intake_notes, ${`${d.date}: ${OUTCOME_STATUSES[d.status]}. ${d.note ?? ""}`.trim()}) END
       WHERE id = ${d.animalId}`;
    if (leaving) {
      await tx`UPDATE adoption_listings SET status = 'closed', closed_at = now() WHERE animal_id = ${d.animalId} AND status IN ('draft', 'published', 'paused')`;
      await closeApplications(tx, a, "This animal is no longer available for adoption.");
    }
    await syncCapacity(user.shelterId, tx);
    return a;
  });
  await audit({ actor: user, action: "intake.status", entityType: "shelter_animal", entityId: d.animalId, summary: `Marked ${a.name} as ${OUTCOME_STATUSES[d.status].toLowerCase()}` });
  return { ok: true, message: `${a.name} is now marked as ${OUTCOME_STATUSES[d.status].toLowerCase()}.` };
}

// --- Adoption listings ----------------------------------------------------------

export async function saveListing(input: Record<string, unknown>): Promise<ActionResult> {
  const user = await requireShelterManager(input.id ? "shelter_listings.edit" : "shelter_listings.create");
  const parsed = parseInput(listingSchema, input);
  if (!parsed.success) return parsed.result;
  const d = parsed.data;
  try {
    const { id, animal } = await sql.begin(async (tx) => {
      const animal = await holdAnimal(tx, d.animalId, user.shelterId);
      if (!STILL_HERE.includes(animal.status)) throw conflict(`${animal.name} is no longer in your care, so they can't be listed.`);
      if (d.publish && animal.status === "in_care") await tx`UPDATE shelter_animals SET status = 'available' WHERE id = ${animal.id}`;
      if (d.id) {
        const [row] = await tx<{ status: string }[]>`
          SELECT status FROM adoption_listings WHERE id = ${d.id} AND animal_id = ${animal.id} AND shelter_id = ${user.shelterId}`;
        if (!row) throw refuse("Listing not found.");
        if (row.status === "closed") throw conflict("This listing is closed. Create a new one if the animal is available again.");
        await tx`
          UPDATE adoption_listings SET headline = ${d.headline}, story = ${d.story}, adoption_fee = ${d.adoptionFee ?? 0}, requirements = ${d.requirements},
                 status = CASE WHEN ${d.publish} THEN 'published' WHEN status = 'paused' THEN 'paused' ELSE 'draft' END,
                 published_at = CASE WHEN ${d.publish} THEN coalesce(published_at, now()) ELSE published_at END
           WHERE id = ${d.id}`;
        return { id: d.id, animal };
      }
      const [open] = await tx`SELECT 1 FROM adoption_listings WHERE animal_id = ${animal.id} AND status IN ('draft', 'published', 'paused')`;
      if (open) throw refuse(`${animal.name} already has a listing. Edit that one instead.`);
      const [row] = await tx<{ id: number }[]>`
        INSERT INTO adoption_listings (animal_id, shelter_id, headline, story, adoption_fee, requirements, status, published_at, created_by)
        VALUES (${animal.id}, ${user.shelterId}, ${d.headline}, ${d.story}, ${d.adoptionFee ?? 0}, ${d.requirements}, ${d.publish ? "published" : "draft"},
                ${d.publish ? new Date() : null}, ${user.id})
        RETURNING id`;
      return { id: row.id, animal };
    });
    await audit({ actor: user, action: d.publish ? "listing.published" : "listing.saved", entityType: "adoption_listing", entityId: id, summary: `${d.publish ? "Published" : "Saved a draft"} adoption listing for ${animal.name}` });
    const [shelter] = await sql<{ verified: boolean }[]>`SELECT verification_status = 'verified' AS verified FROM shelters WHERE id = ${user.shelterId}`;
    const message = !d.publish ? "Draft saved." : shelter.verified ? `${animal.name} is now listed for adoption.` : `Saved as published. It becomes visible once your shelter is verified.`;
    return { ok: true, message, redirect: "/shelter/listings" };
  } catch (err) {
    return unexpected(err, "saveListing");
  }
}

export async function setListingStatus(id: number, status: "published" | "paused" | "closed"): Promise<ActionResult> {
  const user = await requireShelterManager("shelter_listings.edit");
  const animal = await sql.begin(async (tx) => {
    const [ref] = await tx<{ animal_id: number }[]>`SELECT animal_id FROM adoption_listings WHERE id = ${id} AND shelter_id = ${user.shelterId}`;
    if (!ref) throw refuse("Listing not found.");
    const animal = await holdAnimal(tx, ref.animal_id, user.shelterId);
    const [listing] = await tx<{ status: string }[]>`SELECT status FROM adoption_listings WHERE id = ${id}`;
    if (listing.status === status || listing.status === "closed") throw conflict(`This listing is already ${listing.status}.`);
    if (status === "published" && !STILL_HERE.includes(animal.status)) throw conflict(`${animal.name} is no longer in your care.`);
    await tx`
      UPDATE adoption_listings SET status = ${status},
             published_at = CASE WHEN ${status} = 'published' THEN coalesce(published_at, now()) ELSE published_at END,
             closed_at = CASE WHEN ${status} = 'closed' THEN now() ELSE closed_at END
       WHERE id = ${id}`;
    if (status === "published" && animal.status === "in_care") await tx`UPDATE shelter_animals SET status = 'available' WHERE id = ${animal.id}`;
    if (status === "closed" && animal.status === "available") await tx`UPDATE shelter_animals SET status = 'in_care' WHERE id = ${animal.id}`;
    return animal;
  });
  await audit({ actor: user, action: `listing.${status}`, entityType: "adoption_listing", entityId: id, summary: `${status[0].toUpperCase()}${status.slice(1)} the adoption listing for ${animal.name}` });
  return { ok: true, message: status === "paused" ? `Listing paused. ${animal.name} is hidden and won't get new applications.` : `Listing ${status}.` };
}

// --- Applications ----------------------------------------------------------------

const MANAGER_TRANSITIONS: Partial<Record<ApplicationStatus, ApplicationStatus[]>> = {
  submitted: ["under_review", "interview", "approved", "rejected"],
  under_review: ["interview", "approved", "rejected"],
  interview: ["approved", "rejected"],
  approved: ["rejected"],
};

type HeldApplication = { id: number; status: ApplicationStatus; applicant_id: string; applicant_name: string; phone: string; reference_code: string };

/** An application to this shelter together with its animal, held until the transaction ends. */
async function holdApplication(tx: Tx, id: number, shelterId: string) {
  const [ref] = await tx<{ animal_id: number }[]>`SELECT animal_id FROM adoption_applications WHERE id = ${id} AND shelter_id = ${shelterId}`;
  if (!ref) throw refuse("Application not found.");
  const animal = await holdAnimal(tx, ref.animal_id, shelterId);
  const [app] = await tx<HeldApplication[]>`
    SELECT a.id, a.status, a.applicant_id, u.full_name AS applicant_name, a.phone, a.reference_code
      FROM adoption_applications a JOIN users u ON u.id = a.applicant_id WHERE a.id = ${id}`;
  return { app, animal };
}

export async function updateApplication(input: Record<string, unknown>): Promise<ActionResult> {
  const user = await requireShelterManager("shelter_applications.approve");
  const parsed = parseInput(
    z.object({
      applicationId: z.coerce.number().int().positive(),
      status: enumOf(APPLICATION_STATUS_LABELS, "a status"),
      note: optionalText(1000),
    }),
    input,
  );
  if (!parsed.success) return parsed.result;
  const d = parsed.data;
  if (d.status === "rejected" && !d.note) return fail("Tell the applicant why, so they can improve a future application.", { note: "A short reason is required" });
  const label = APPLICATION_STATUS_LABELS[d.status].toLowerCase();
  const { app, animal } = await sql.begin(async (tx) => {
    const held = await holdApplication(tx, d.applicationId, user.shelterId);
    const { app, animal } = held;
    if (!(MANAGER_TRANSITIONS[app.status] ?? []).includes(d.status)) {
      throw conflict(app.status === d.status ? `This application is already ${label}.` : `An application that is ${APPLICATION_STATUS_LABELS[app.status].toLowerCase()} can't be changed to ${label}.`);
    }
    if (d.status === "approved") {
      if (!STILL_HERE.includes(animal.status)) throw conflict(`${animal.name} is no longer in your care.`);
      const [chosen] = await tx<{ name: string; reference_code: string }[]>`
        SELECT u.full_name AS name, a.reference_code FROM adoption_applications a JOIN users u ON u.id = a.applicant_id
         WHERE a.animal_id = ${animal.id} AND a.status = 'approved' LIMIT 1`;
      if (chosen) throw conflict(`${animal.name} is already reserved for ${chosen.name} (${chosen.reference_code}). Decline that application first to choose someone else.`);
    }
    await tx`
      UPDATE adoption_applications SET status = ${d.status}, status_note = ${d.note}, reviewed_by = ${user.id},
             decided_at = CASE WHEN ${d.status} IN ('approved', 'rejected') THEN now() ELSE decided_at END
       WHERE id = ${app.id}`;
    if (d.status === "approved") await tx`UPDATE shelter_animals SET status = 'reserved' WHERE id = ${animal.id} AND status IN ('available', 'in_care')`;
    if (app.status === "approved" && d.status === "rejected") await releaseReservation(tx, animal.id);
    await notify("adoption.application_status", [app.applicant_id], { animal: animal.name, status: label, note: d.note ?? "", ref: app.reference_code }, "/account/applications", tx);
    return held;
  });
  await audit({ actor: user, action: `adoption.${d.status}`, entityType: "adoption_application", entityId: app.id, summary: `Marked application ${app.reference_code} for ${animal.name} as ${label}` });
  return { ok: true, message: `Application marked as ${label}. The applicant has been notified.` };
}

export async function saveApplicationNotes(input: Record<string, unknown>): Promise<ActionResult> {
  const user = await requireShelterManager("shelter_applications.approve");
  const parsed = parseInput(z.object({ applicationId: z.coerce.number().int().positive(), internalNotes: optionalText(4000) }), input);
  if (!parsed.success) return parsed.result;
  const r = await sql`UPDATE adoption_applications SET internal_notes = ${parsed.data.internalNotes} WHERE id = ${parsed.data.applicationId} AND shelter_id = ${user.shelterId}`;
  if (!r.count) return fail("Application not found.");
  return { ok: true, message: "Notes saved. Only your shelter team sees them." };
}

// --- Adoptions and follow-ups -------------------------------------------------------

/** Completes an approved application, or records a walk-in adoption for an animal. */
export async function recordAdoption(input: Record<string, unknown>): Promise<ActionResult> {
  const user = await requireShelterManager("shelter_adoptions.create");
  const parsed = parseInput(adoptionSchema, input);
  if (!parsed.success) return parsed.result;
  const d = parsed.data;
  if (!d.applicationId && !d.animalId) return fail("Choose the animal.");
  if (!d.applicationId && !d.adopterName) return fail("Enter the adopter's name.", { adopterName: "Required" });
  try {
    const { adoptionId, animal, adopterName, others } = await sql.begin(async (tx) => {
      const held = d.applicationId ? await holdApplication(tx, d.applicationId, user.shelterId) : null;
      const app = held?.app;
      const animal = held?.animal ?? (await holdAnimal(tx, d.animalId!, user.shelterId));
      if (!STILL_HERE.includes(animal.status)) throw conflict(`${animal.name} is no longer in your care.`);
      if (app && app.status !== "approved") throw conflict("Approve the application before completing the adoption.");

      const adopterName = app?.applicant_name ?? d.adopterName!;
      const [row] = await tx<{ id: number }[]>`
        INSERT INTO adoptions (application_id, animal_id, shelter_id, adopter_id, adopter_name, adopter_phone, adopted_on, fee_paid, notes, recorded_by)
        VALUES (${app?.id ?? null}, ${animal.id}, ${user.shelterId}, ${app?.applicant_id ?? null}, ${adopterName}, ${app?.phone ?? d.adopterPhone},
                ${d.adoptedOn}, ${d.feePaid ?? null}, ${d.notes}, ${user.id})
        RETURNING id`;
      if (app) await tx`UPDATE adoption_applications SET status = 'completed', decided_at = coalesce(decided_at, now()) WHERE id = ${app.id}`;
      await tx`UPDATE shelter_animals SET status = 'adopted', outcome_date = ${d.adoptedOn} WHERE id = ${animal.id}`;
      await tx`UPDATE adoption_listings SET status = 'closed', closed_at = now() WHERE animal_id = ${animal.id} AND status IN ('draft', 'published', 'paused')`;
      const others = await closeApplications(tx, animal, `${animal.name} has been adopted by another family. Thank you for applying.`, app?.id);
      await syncCapacity(user.shelterId, tx);
      if (app) {
        await notify("adoption.application_status", [app.applicant_id], {
          animal: animal.name, status: "adoption completed", note: `Congratulations on adopting ${animal.name}! The shelter may check in with you over the coming months.`, ref: app.reference_code,
        }, "/account/applications", tx);
      }
      return { adoptionId: row.id, animal, adopterName, others };
    });
    await audit({ actor: user, action: "adoption.completed", entityType: "adoption", entityId: adoptionId, summary: `Recorded the adoption of ${animal.name} by ${adopterName}` });
    return { ok: true, message: `${animal.name}'s adoption is recorded.${others ? ` ${others} other applicant${others === 1 ? " was" : "s were"} notified.` : ""}`, redirect: `/shelter/adoptions/${adoptionId}` };
  } catch (err) {
    return unexpected(err, "recordAdoption");
  }
}

export async function addFollowup(input: Record<string, unknown>): Promise<ActionResult> {
  const user = await requireShelterManager("shelter_adoptions.create");
  const parsed = parseInput(
    z.object({
      adoptionId: z.coerce.number().int().positive(),
      followupDate: pastDate("Date"),
      method: enumOf(FOLLOWUP_METHOD_LABELS, "how you checked in"),
      wellbeing: enumOf(WELLBEING_LABELS, "how the animal is doing"),
      notes: optionalText(2000),
    }),
    input,
  );
  if (!parsed.success) return parsed.result;
  const d = parsed.data;
  if (d.wellbeing !== "thriving" && !d.notes) return fail("Add a note about what you found.", { notes: "Describe the situation" });
  const animal = await sql.begin(async (tx) => {
    const [ref] = await tx<{ animal_id: number }[]>`SELECT animal_id FROM adoptions WHERE id = ${d.adoptionId} AND shelter_id = ${user.shelterId}`;
    if (!ref) throw refuse("Adoption not found.");
    const animal = await holdAnimal(tx, ref.animal_id, user.shelterId);
    const [same] = await tx`
      SELECT 1 FROM adoption_followups
       WHERE adoption_id = ${d.adoptionId} AND followup_date = ${d.followupDate} AND method = ${d.method}
         AND wellbeing = ${d.wellbeing} AND notes IS NOT DISTINCT FROM ${d.notes}`;
    if (same) throw conflict("This follow-up is already recorded.");
    if (d.wellbeing === "returned") {
      const [latest] = await tx<{ id: number }[]>`SELECT id FROM adoptions WHERE animal_id = ${animal.id} ORDER BY adopted_on DESC, id DESC LIMIT 1`;
      if (animal.status !== "adopted" || latest.id !== d.adoptionId) throw conflict(`${animal.name} is no longer with this adopter, so they can't be marked as returned.`);
    }
    await tx`
      INSERT INTO adoption_followups (adoption_id, followup_date, method, wellbeing, notes, recorded_by)
      VALUES (${d.adoptionId}, ${d.followupDate}, ${d.method}, ${d.wellbeing}, ${d.notes}, ${user.id})`;
    if (d.wellbeing === "returned") {
      // The animal is back: it re-enters care as a returned adoption.
      await tx`
        UPDATE shelter_animals SET status = 'in_care', outcome_date = NULL, intake_type = 'returned', intake_date = ${d.followupDate}
         WHERE id = ${animal.id}`;
      await syncCapacity(user.shelterId, tx);
    }
    return animal;
  });
  await audit({ actor: user, action: "adoption.followup", entityType: "adoption", entityId: d.adoptionId, summary: `Recorded a follow-up for ${animal.name}: ${WELLBEING_LABELS[d.wellbeing].toLowerCase()}` });
  return { ok: true, message: d.wellbeing === "returned" ? `${animal.name} is back in your care. Their record has been reopened.` : "Follow-up recorded." };
}

/** Data for /shelter. Lists the person's role doesn't include come back empty. */
export async function dashboard(user: SessionUser & { shelterId: string }) {
  const shelter = await getManagedShelter(user.shelterId);
  const seesAnimals = can(user, "shelter_animals.view");
  const seesApplications = can(user, "shelter_applications.view");
  const seesAdoptions = can(user, "shelter_adoptions.view");
  const [[c], applications, intakes, followupsDue, attention] = await Promise.all([
    sql<{ in_care: number; available: number; reserved: number; unlisted: number; new_apps: number; interviews: number; adopted_month: number; adopted_year: number }[]>`
      SELECT count(*) FILTER (WHERE a.status = ANY(${IN_CARE as unknown as string[]}))::int AS in_care,
             count(*) FILTER (WHERE a.status = 'available')::int AS available,
             count(*) FILTER (WHERE a.status = 'reserved')::int AS reserved,
             count(*) FILTER (WHERE a.status = 'in_care' AND NOT EXISTS (
               SELECT 1 FROM adoption_listings l WHERE l.animal_id = a.id AND l.status IN ('draft', 'published', 'paused')))::int AS unlisted,
             (SELECT count(*)::int FROM adoption_applications WHERE shelter_id = ${user.shelterId} AND status IN ('submitted', 'under_review')) AS new_apps,
             (SELECT count(*)::int FROM adoption_applications WHERE shelter_id = ${user.shelterId} AND status = 'interview') AS interviews,
             (SELECT count(*)::int FROM adoptions WHERE shelter_id = ${user.shelterId} AND adopted_on >= date_trunc('month', now())::date) AS adopted_month,
             (SELECT count(*)::int FROM adoptions WHERE shelter_id = ${user.shelterId} AND adopted_on >= date_trunc('year', now())::date) AS adopted_year
        FROM shelter_animals a WHERE a.shelter_id = ${user.shelterId}`,
    sql<{ id: number; reference_code: string; status: string; applicant: string; animal: string; created_at: Date }[]>`
      SELECT ap.id, ap.reference_code, ap.status, u.full_name AS applicant, a.name AS animal, ap.created_at
        FROM adoption_applications ap JOIN users u ON u.id = ap.applicant_id JOIN shelter_animals a ON a.id = ap.animal_id
       WHERE ${seesApplications} AND ap.shelter_id = ${user.shelterId} AND ap.status IN ('submitted', 'under_review', 'interview', 'approved')
       ORDER BY CASE ap.status WHEN 'submitted' THEN 0 WHEN 'approved' THEN 1 ELSE 2 END, ap.created_at LIMIT 6`,
    sql<{ id: number; name: string; animal_type: string; intake_type: string; intake_date: Date; status: string; photo: string | null }[]>`
      SELECT a.id, a.name, a.animal_type, a.intake_type, a.intake_date, a.status, ${animalPhotoSql()} AS photo
        FROM shelter_animals a WHERE ${seesAnimals} AND a.shelter_id = ${user.shelterId} ORDER BY a.intake_date DESC, a.id DESC LIMIT 5`,
    sql<{ id: number; animal: string; adopter_name: string; adopted_on: Date; last_followup: Date | null }[]>`
      SELECT d.id, a.name AS animal, d.adopter_name, d.adopted_on, max(f.followup_date) AS last_followup
        FROM adoptions d JOIN shelter_animals a ON a.id = d.animal_id LEFT JOIN adoption_followups f ON f.adoption_id = d.id
       WHERE ${seesAdoptions} AND d.shelter_id = ${user.shelterId} AND d.adopted_on BETWEEN current_date - 180 AND current_date - 14 AND a.status = 'adopted'
       GROUP BY d.id, a.name
      HAVING max(f.followup_date) IS NULL OR max(f.followup_date) < current_date - 45
       ORDER BY d.adopted_on LIMIT 5`,
    sql<{ id: number; name: string; condition: string; status: string }[]>`
      SELECT a.id, a.name, a.condition, a.status FROM shelter_animals a
       WHERE ${seesAnimals} AND a.shelter_id = ${user.shelterId} AND a.status = ANY(${IN_CARE as unknown as string[]}) AND a.condition IN ('critical', 'under_treatment')
       ORDER BY a.condition = 'critical' DESC, a.name LIMIT 6`,
  ]);
  return { shelter, c, applications, intakes, followupsDue, attention };
}

/** Data for /shelter/animals. */
export async function animals(user: SessionUser & { shelterId: string }, sp: Record<string, string | undefined>) {
  const searchParams = sp;
  const GROUPS: Record<string, string[]> = {
    care: [...IN_CARE],
    in_care: ["in_care"],
    available: ["available", "reserved"],
    left: ["adopted", "transferred", "returned_to_owner", "deceased"],
  };
  const p = readListParams(await searchParams, { sorts: ["intake", "name"] as const, defaultSort: "intake" });
  const status = p.get("status") ?? "care";
  const type = p.get("type");
  const condition = p.get("condition");
  const statuses = GROUPS[status] ?? null;
  const where = sql`
    a.shelter_id = ${user.shelterId}
    ${statuses ? sql`AND a.status = ANY(${statuses})` : sql``}
    ${type && type in SHELTER_ANIMAL_TYPES ? sql`AND a.animal_type = ${type}` : sql``}
    ${condition && condition in CONDITION_LABELS ? sql`AND a.condition = ${condition}` : sql``}
    ${p.q ? sql`AND (${contains(p.q, "a.name", "a.code", "a.breed", "a.microchip_id")})` : sql``}`;
  const dir = p.dir === "asc" ? sql`ASC` : sql`DESC`;
  const order = p.sort === "name" ? sql`a.name ${dir}` : sql`a.intake_date ${dir}, a.id ${dir}`;

  const [rows, [{ total }], counts] = await Promise.all([
    sql<AnimalRow[]>`
      SELECT a.id, a.name, a.code, a.animal_type, a.breed, a.sex, a.age_group, a.status, a.condition, a.intake_date, a.intake_type,
             ${animalPhotoSql()} AS photo, l.id AS listing_id, l.status AS listing_status,
             (SELECT count(*)::int FROM adoption_applications ap WHERE ap.animal_id = a.id AND ap.status IN ('submitted', 'under_review', 'interview', 'approved')) AS applications
        FROM shelter_animals a
        LEFT JOIN LATERAL (SELECT id, status FROM adoption_listings WHERE animal_id = a.id ORDER BY created_at DESC LIMIT 1) l ON true
       WHERE ${where} ORDER BY ${order} LIMIT ${p.size} OFFSET ${p.offset}`,
    sql<{ total: number }[]>`SELECT count(*)::int AS total FROM shelter_animals a WHERE ${where}`,
    sql<{ status: string; n: number }[]>`SELECT status, count(*)::int AS n FROM shelter_animals WHERE shelter_id = ${user.shelterId} GROUP BY 1`,
  ]);
  return { rows, total, counts };
}

/** Data for /shelter/animals/[id]. Applicants and adopters only for people who may see them. */
export async function animal(user: SessionUser & { shelterId: string }, id: number) {
  // The record is passed through as stored; the web app's form shapes it.
  type AnimalValues = { id: number; name: string; [field: string]: unknown };
  const [a] = await sql<(AnimalValues & { status: string; days: number; outcome_date: string | null; created_by_name: string | null })[]>`
    SELECT a.id, a.name, a.code, a.animal_type, a.breed, a.sex, a.age_group, to_char(a.estimated_birth, 'YYYY-MM-DD') AS estimated_birth,
           a.size, a.color, a.weight_kg::text, to_char(a.intake_date, 'YYYY-MM-DD') AS intake_date, a.intake_type, a.intake_notes,
           r.reference_code AS rescue_ref, a.condition, a.medical_notes, a.vaccinated, a.neutered, a.dewormed, a.microchip_id, a.temperament,
           a.good_with_kids, a.good_with_dogs, a.good_with_cats, a.status, to_char(a.outcome_date, 'YYYY-MM-DD') AS outcome_date,
           (coalesce(a.outcome_date, current_date) - a.intake_date)::int AS days, u.full_name AS created_by_name
      FROM shelter_animals a LEFT JOIN rescue_reports r ON r.id = a.rescue_report_id LEFT JOIN users u ON u.id = a.created_by
     WHERE a.id = ${Number(id)} AND a.shelter_id = ${user.shelterId}`;
  if (!a) throw notFound();
  const [photos, listings, applications, [adoption]] = await Promise.all([
    listAttachments("shelter_animal", a.id),
    sql<{ id: number; status: string; headline: string; published_at: Date | null; closed_at: Date | null }[]>`
      SELECT id, status, headline, published_at, closed_at FROM adoption_listings WHERE animal_id = ${a.id} ORDER BY created_at DESC`,
    sql<{ id: number; reference_code: string; status: string; applicant: string; created_at: Date }[]>`
      SELECT ap.id, ap.reference_code, ap.status, u.full_name AS applicant, ap.created_at
        FROM adoption_applications ap JOIN users u ON u.id = ap.applicant_id
       WHERE ${can(user, "shelter_applications.view")} AND ap.animal_id = ${a.id} ORDER BY ap.created_at DESC`,
    sql<{ id: number; adopter_name: string; adopted_on: Date }[]>`
      SELECT id, adopter_name, adopted_on FROM adoptions
       WHERE ${can(user, "shelter_adoptions.view")} AND animal_id = ${a.id} ORDER BY adopted_on DESC LIMIT 1`,
  ]);
  return { a, photos, listings, applications, adoption };
}

/** Data for /shelter/listings. */
export async function listings(user: SessionUser & { shelterId: string }, statusParam: string) {
  const TABS = ["published", "draft", "paused", "closed"] as const;
  const tab = statusParam;
  const status = TABS.find((t) => t === tab) ?? null;
  const shelter = await getManagedShelter(user.shelterId);
  const [rows, counts] = await Promise.all([
    sql<{ id: number; headline: string; status: string; adoption_fee: string; published_at: Date | null; updated_at: Date; animal_id: number; name: string; animal_type: string; animal_status: string; photo: string | null; open_apps: number; total_apps: number }[]>`
      SELECT l.id, l.headline, l.status, l.adoption_fee::text, l.published_at, l.updated_at, a.id AS animal_id, a.name, a.animal_type, a.status AS animal_status,
             ${animalPhotoSql()} AS photo,
             (SELECT count(*)::int FROM adoption_applications ap WHERE ap.listing_id = l.id AND ap.status IN ('submitted', 'under_review', 'interview', 'approved')) AS open_apps,
             (SELECT count(*)::int FROM adoption_applications ap WHERE ap.listing_id = l.id) AS total_apps
        FROM adoption_listings l JOIN shelter_animals a ON a.id = l.animal_id
       WHERE l.shelter_id = ${user.shelterId} ${status ? sql`AND l.status = ${status}` : sql`AND l.status <> 'closed'`}
       ORDER BY CASE l.status WHEN 'published' THEN 0 WHEN 'draft' THEN 1 WHEN 'paused' THEN 2 ELSE 3 END, l.updated_at DESC
       LIMIT 200`,
    sql<{ status: string; n: number }[]>`SELECT status, count(*)::int AS n FROM adoption_listings WHERE shelter_id = ${user.shelterId} GROUP BY 1`,
  ]);
  return { shelter, rows, counts };
}

/** Data for /shelter/adoptions. */
export async function adoptions(user: SessionUser & { shelterId: string }, sp: Record<string, string | undefined>) {
  const searchParams = sp;
  const p = readListParams(await searchParams, { sorts: ["adopted"] as const, defaultSort: "adopted" });
  const view = p.get("view");
  const where = sql`
    d.shelter_id = ${user.shelterId}
    ${p.q ? sql`AND (${contains(p.q, "a.name", "d.adopter_name")})` : sql``}
    ${view === "due" ? sql`AND a.status = 'adopted' AND d.adopted_on BETWEEN current_date - 180 AND current_date - 14
         AND NOT EXISTS (SELECT 1 FROM adoption_followups f WHERE f.adoption_id = d.id AND f.followup_date >= current_date - 45)` : sql``}
    ${view === "concerns" ? sql`AND (SELECT f.wellbeing FROM adoption_followups f WHERE f.adoption_id = d.id ORDER BY f.followup_date DESC, f.id DESC LIMIT 1) IN ('concerns', 'returned')` : sql``}`;

  const [rows, [{ total }], [s]] = await Promise.all([
    sql<{ id: number; animal: string; animal_type: string; photo: string | null; adopter_name: string; adopted_on: Date; fee_paid: string | null; reference_code: string | null; followups: number; last_wellbeing: string | null; last_followup: Date | null }[]>`
      SELECT d.id, a.name AS animal, a.animal_type, ${animalPhotoSql()} AS photo, d.adopter_name, d.adopted_on, d.fee_paid::text, ap.reference_code,
             (SELECT count(*)::int FROM adoption_followups f WHERE f.adoption_id = d.id) AS followups,
             (SELECT f.wellbeing FROM adoption_followups f WHERE f.adoption_id = d.id ORDER BY f.followup_date DESC, f.id DESC LIMIT 1) AS last_wellbeing,
             (SELECT max(f.followup_date) FROM adoption_followups f WHERE f.adoption_id = d.id) AS last_followup
        FROM adoptions d JOIN shelter_animals a ON a.id = d.animal_id LEFT JOIN adoption_applications ap ON ap.id = d.application_id
       WHERE ${where}
       ORDER BY d.adopted_on ${p.dir === "asc" ? sql`ASC` : sql`DESC`}, d.id DESC
       LIMIT ${p.size} OFFSET ${p.offset}`,
    sql<{ total: number }[]>`SELECT count(*)::int AS total FROM adoptions d JOIN shelter_animals a ON a.id = d.animal_id WHERE ${where}`,
    sql<{ all: number; year: number; followups: number; returned: number; online: number }[]>`
      SELECT count(*)::int AS all,
             count(*) FILTER (WHERE d.adopted_on >= date_trunc('year', now())::date)::int AS year,
             (SELECT count(*)::int FROM adoption_followups f JOIN adoptions x ON x.id = f.adoption_id WHERE x.shelter_id = ${user.shelterId}) AS followups,
             (SELECT count(DISTINCT f.adoption_id)::int FROM adoption_followups f JOIN adoptions x ON x.id = f.adoption_id WHERE x.shelter_id = ${user.shelterId} AND f.wellbeing = 'returned') AS returned,
             count(*) FILTER (WHERE d.application_id IS NOT NULL)::int AS online
        FROM adoptions d WHERE d.shelter_id = ${user.shelterId}`,
  ]);
  return { rows, total, s };
}

/** Data for /shelter/adoptions/[id]. */
export async function adoption(user: SessionUser & { shelterId: string }, id: number) {
  const [d] = await sql<{ id: number; adopter_name: string; adopter_phone: string | null; adopter_email: string | null; adopted_on: Date; fee_paid: string | null; notes: string | null; application_id: number | null; reference_code: string | null; recorded_by: string | null; animal_id: number; animal: string; animal_type: string; animal_status: string; photo: string | null; days_home: number }[]>`
    SELECT d.id, d.adopter_name, d.adopter_phone, u.email AS adopter_email, d.adopted_on, d.fee_paid::text, d.notes, d.application_id, ap.reference_code,
           rb.full_name AS recorded_by, a.id AS animal_id, a.name AS animal, a.animal_type, a.status AS animal_status, ${animalPhotoSql()} AS photo,
           (current_date - d.adopted_on)::int AS days_home
      FROM adoptions d JOIN shelter_animals a ON a.id = d.animal_id
      LEFT JOIN users u ON u.id = d.adopter_id LEFT JOIN users rb ON rb.id = d.recorded_by
      LEFT JOIN adoption_applications ap ON ap.id = d.application_id
     WHERE d.id = ${Number(id)} AND d.shelter_id = ${user.shelterId}`;
  if (!d) throw notFound();
  const followups = await sql<{ id: number; followup_date: Date; method: string; wellbeing: string; notes: string | null; recorded_by: string | null }[]>`
    SELECT f.id, f.followup_date, f.method, f.wellbeing, f.notes, u.full_name AS recorded_by
      FROM adoption_followups f LEFT JOIN users u ON u.id = f.recorded_by WHERE f.adoption_id = ${d.id} ORDER BY f.followup_date DESC, f.id DESC`;
  return { d, followups };
}

/** Data for /shelter/applications. */
export async function applications(user: SessionUser & { shelterId: string }, sp: Record<string, string | undefined>) {
  const searchParams = sp;
  const GROUPS: Record<string, string[]> = {
    review: ["submitted", "under_review"],
    interview: ["interview"],
    approved: ["approved"],
    closed: ["completed", "rejected", "withdrawn"],
  };
  const p = readListParams(await searchParams, { sorts: ["created"] as const, defaultSort: "created", defaultDir: "asc" });
  const tab = p.get("status");
  const statuses = tab ? (GROUPS[tab] ?? null) : [...GROUPS.review, ...GROUPS.interview, ...GROUPS.approved];
  const listing = Number(p.get("listing")) || null;
  const animal = Number(p.get("animal")) || null;
  const where = sql`
    ap.shelter_id = ${user.shelterId}
    ${statuses ? sql`AND ap.status = ANY(${statuses})` : sql``}
    ${listing ? sql`AND ap.listing_id = ${listing}` : sql``}
    ${animal ? sql`AND ap.animal_id = ${animal}` : sql``}
    ${p.q ? sql`AND (${contains(p.q, "u.full_name", "ap.reference_code", "a.name")})` : sql``}`;

  const [rows, [{ total }], counts, [scope]] = await Promise.all([
    sql<{ id: number; reference_code: string; status: string; applicant: string; animal: string; animal_type: string; photo: string | null; home_type: string; home_ownership: string; has_children: boolean; other_pets: string | null; created_at: Date; updated_at: Date }[]>`
      SELECT ap.id, ap.reference_code, ap.status, u.full_name AS applicant, a.name AS animal, a.animal_type, ${animalPhotoSql()} AS photo,
             ap.home_type, ap.home_ownership, ap.has_children, ap.other_pets, ap.created_at, ap.updated_at
        FROM adoption_applications ap JOIN users u ON u.id = ap.applicant_id JOIN shelter_animals a ON a.id = ap.animal_id
       WHERE ${where}
       ORDER BY ${tab === "closed" ? sql`ap.updated_at DESC` : sql`ap.created_at ${p.dir === "desc" ? sql`DESC` : sql`ASC`}`}
       LIMIT ${p.size} OFFSET ${p.offset}`,
    sql<{ total: number }[]>`
      SELECT count(*)::int AS total FROM adoption_applications ap JOIN users u ON u.id = ap.applicant_id JOIN shelter_animals a ON a.id = ap.animal_id WHERE ${where}`,
    sql<{ status: string; n: number }[]>`SELECT status, count(*)::int AS n FROM adoption_applications WHERE shelter_id = ${user.shelterId} GROUP BY 1`,
    listing || animal
      ? sql<{ name: string }[]>`SELECT name FROM shelter_animals WHERE shelter_id = ${user.shelterId} AND id = ${animal ?? sql`(SELECT animal_id FROM adoption_listings WHERE id = ${listing})`}`
      : Promise.resolve([] as { name: string }[]),
  ]);
  return { rows, total, counts, scope };
}

/** Data for /shelter/applications/[id]. */
export async function application(user: SessionUser & { shelterId: string }, id: number) {
  // Passed through as stored; the web app types it for its form.
  type Application = { id: number; applicant_id: string; animal_id: number; [field: string]: unknown };
  const [a] = await sql<Application[]>`
    SELECT ap.id, ap.reference_code, ap.status, ap.status_note, ap.internal_notes, ap.phone, ap.address, concat_ws(', ', c.name, p.name) AS city,
           ap.home_type, ap.home_ownership, ap.has_yard, ap.household_size, ap.has_children, ap.other_pets, ap.pet_experience, ap.hours_alone,
           ap.reason, ap.created_at, ap.decided_at, rv.full_name AS reviewer,
           u.id AS applicant_id, u.full_name AS applicant, u.email, u.created_at AS member_since,
           an.id AS animal_id, an.name AS animal, an.animal_type, an.age_group, an.breed, an.status AS animal_status,
           (SELECT at.id::text FROM attachments at WHERE at.entity_type = 'shelter_animal' AND at.entity_id = an.id::text ORDER BY at.sort_order LIMIT 1) AS photo,
           ap.listing_id, (SELECT d.id FROM adoptions d WHERE d.application_id = ap.id) AS adoption_id
      FROM adoption_applications ap
      JOIN users u ON u.id = ap.applicant_id
      JOIN shelter_animals an ON an.id = ap.animal_id
      LEFT JOIN users rv ON rv.id = ap.reviewed_by
      LEFT JOIN cities c ON c.code = ap.city_code
      LEFT JOIN provinces p ON p.code = c.province_code
     WHERE ap.id = ${Number(id)} AND ap.shelter_id = ${user.shelterId}`;
  if (!a) throw notFound();
  const [history, others] = await Promise.all([
    sql<{ id: number; reference_code: string; status: string; animal: string; created_at: Date }[]>`
      SELECT ap.id, ap.reference_code, ap.status, an.name AS animal, ap.created_at
        FROM adoption_applications ap JOIN shelter_animals an ON an.id = ap.animal_id
       WHERE ap.applicant_id = ${a.applicant_id} AND ap.shelter_id = ${user.shelterId} AND ap.id <> ${a.id} ORDER BY ap.created_at DESC LIMIT 5`,
    sql<{ n: number }[]>`
      SELECT count(*)::int AS n FROM adoption_applications WHERE animal_id = ${a.animal_id} AND id <> ${a.id} AND status IN ('submitted', 'under_review', 'interview', 'approved')`,
  ]);
  return { a, history, others };
}

/** Data for /shelter/capacity. */
export async function capacity(user: SessionUser & { shelterId: string }) {
  const shelter = await getManagedShelter(user.shelterId);
  const inCare = IN_CARE as unknown as string[];
  const [byType, byCondition, monthly, [stay]] = await Promise.all([
    sql<{ key: string; value: number }[]>`
      SELECT animal_type AS key, count(*)::int AS value FROM shelter_animals WHERE shelter_id = ${user.shelterId} AND status = ANY(${inCare}) GROUP BY 1 ORDER BY 2 DESC`,
    sql<{ key: string; value: number }[]>`
      SELECT condition AS key, count(*)::int AS value FROM shelter_animals WHERE shelter_id = ${user.shelterId} AND status = ANY(${inCare}) GROUP BY 1 ORDER BY 2 DESC`,
    sql<{ label: string; intakes: number; outcomes: number }[]>`
      WITH m AS (SELECT generate_series(date_trunc('month', now()) - interval '11 months', date_trunc('month', now()), interval '1 month') AS t)
      SELECT to_char(m.t, 'Mon') AS label,
             (SELECT count(*)::int FROM shelter_animals a WHERE a.shelter_id = ${user.shelterId} AND a.intake_date >= m.t::date AND a.intake_date < (m.t + interval '1 month')::date) AS intakes,
             (SELECT count(*)::int FROM shelter_animals a WHERE a.shelter_id = ${user.shelterId} AND a.outcome_date >= m.t::date AND a.outcome_date < (m.t + interval '1 month')::date) AS outcomes
        FROM m ORDER BY m.t`,
    sql<{ median_days: number | null; longest: number | null; longest_name: string | null }[]>`
      SELECT (SELECT percentile_cont(0.5) WITHIN GROUP (ORDER BY outcome_date - intake_date) FROM shelter_animals
               WHERE shelter_id = ${user.shelterId} AND status = 'adopted' AND outcome_date >= current_date - 365)::float8 AS median_days,
             x.days AS longest, x.name AS longest_name
        FROM (SELECT (current_date - intake_date)::int AS days, name FROM shelter_animals
               WHERE shelter_id = ${user.shelterId} AND status = ANY(${inCare}) ORDER BY intake_date LIMIT 1) x
       RIGHT JOIN (SELECT 1) one ON true`,
  ]);
  return { shelter, byType, byCondition, monthly, stay };
}

/** Data for /shelter/listings/[id]. */
export async function listing(user: SessionUser & { shelterId: string }, id: number) {
  // Passed through as stored; the web app types it for its form.
  type ListingValues = { id: number; [field: string]: unknown };
  const [l] = await sql<(ListingValues & { name: string; animal_type: string; photo: string | null; published_at: Date | null; closed_at: Date | null })[]>`
    SELECT l.id, l.animal_id, l.headline, l.story, l.adoption_fee::text, l.requirements, l.status, l.published_at, l.closed_at,
           a.name, a.animal_type, ${animalPhotoSql()} AS photo
      FROM adoption_listings l JOIN shelter_animals a ON a.id = l.animal_id
     WHERE l.id = ${Number(id)} AND l.shelter_id = ${user.shelterId}`;
  if (!l) throw notFound();
  const [shelter, applications] = await Promise.all([
    getManagedShelter(user.shelterId),
    sql<{ id: number; reference_code: string; status: string; applicant: string; created_at: Date }[]>`
      SELECT ap.id, ap.reference_code, ap.status, u.full_name AS applicant, ap.created_at
        FROM adoption_applications ap JOIN users u ON u.id = ap.applicant_id WHERE ap.listing_id = ${l.id} ORDER BY ap.created_at DESC`,
  ]);
  return { l, shelter, applications };
}

/** Data for /shelter/listings/new. */
export async function listableAnimals(user: SessionUser & { shelterId: string }) {
  const animals = await sql<{ id: number; name: string; animal_type: string; age_group: string; breed: string | null }[]>`
    SELECT a.id, a.name, a.animal_type, a.age_group, a.breed FROM shelter_animals a
     WHERE a.shelter_id = ${user.shelterId} AND a.status IN ('in_care', 'available', 'reserved')
       AND NOT EXISTS (SELECT 1 FROM adoption_listings l WHERE l.animal_id = a.id AND l.status IN ('draft', 'published', 'paused'))
     ORDER BY a.name`;
  return { animals };
}

/** Data for /shelter/profile. */
export async function profile(user: SessionUser & { shelterId: string }) {
  type ShelterFormValues = Record<string, unknown>;
  const shelter = await getManagedShelter(user.shelterId);
  const [[values], managers] = await Promise.all([
    sql<ShelterFormValues[]>`
      SELECT id, name, org_type, description, address, latitude, longitude, phone, email, website, facebook_url, operating_hours,
             services, animals_accepted, capacity_total, accepts_intake
        FROM shelters WHERE id = ${user.shelterId}`,
    sql<{ id: string; full_name: string; email: string }[]>`SELECT id, full_name, email FROM users WHERE shelter_id = ${user.shelterId} AND status = 'active' ORDER BY full_name`,
  ]);
  return { shelter, values, managers };
}
