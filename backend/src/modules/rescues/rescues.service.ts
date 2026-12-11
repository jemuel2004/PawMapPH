import { z } from "zod";
import { conflict, fail, parseInput, refuse, unexpected, type ActionResult } from "@pawmap/shared/action";
import { can } from "@pawmap/shared/permissions";
import { claimAttachments } from "@/lib/attachments";
import { audit } from "@/lib/audit";
import { requirePermission, requireUser, type SessionUser } from "@/lib/auth";
import { RESCUE_ANIMAL_TYPES, RESCUE_OUTCOME_LABELS, RESCUE_STATUS_LABELS, URGENCY_LABELS, type RescueStatus } from "@pawmap/shared/constants";
import { sql, takeTurns, type Db, type Tx } from "@/config/database";
import { detectRescueDuplicates, findRepeatRescueReport } from "@/lib/duplicates";
import { locateAdminArea, listProvinces } from "@/lib/geo";
import { notify, teamIds } from "@/lib/notify";
import { getSettings } from "@/lib/settings";
import { enumOf, idList, optionalText, requiredText } from "@pawmap/shared/validation";
import { reportSchema } from "./rescues.validation";
import { likePattern, readListParams } from "@pawmap/shared/list-params";
import { getReportPhotos, getRescueDetail, getRescueTimeline, suggestRescuers } from "@/database/queries/rescues";
import { notFound } from "@/utils/http-error";

type ReportRow = {
  id: number;
  reference_code: string;
  reporter_id: string;
  status: RescueStatus;
  animal_type: keyof typeof RESCUE_ANIMAL_TYPES;
  urgency: string;
  assigned_rescuer_id: string | null;
  place: string | null;
};

async function loadReport(id: number, db: Db = sql) {
  const [r] = await db<ReportRow[]>`
    SELECT r.id, r.reference_code, r.reporter_id, r.status, r.animal_type, r.urgency, r.assigned_rescuer_id,
           concat_ws(', ', c.name, p.name) AS place
      FROM rescue_reports r
      LEFT JOIN cities c ON c.code = r.city_code
      LEFT JOIN provinces p ON p.code = r.province_code
     WHERE r.id = ${id}`;
  return r ?? null;
}

/**
 * The report as it is now, held until the transaction ends. Two people deciding on one report
 * at the same moment take turns, so the second one sees what the first one did.
 */
async function holdReport(tx: Tx, id: number) {
  await tx`SELECT 1 FROM rescue_reports WHERE id = ${id} FOR UPDATE`;
  const r = await loadReport(id, tx);
  if (!r) throw refuse("Report not found.");
  return r;
}

const statusLabel = (status: RescueStatus) => RESCUE_STATUS_LABELS[status].toLowerCase();

async function addUpdate(
  db: Db,
  u: { reportId: number; authorId: string; kind: string; from?: string | null; to?: string | null; body?: string | null; internal?: boolean },
) {
  const [row] = await db<{ id: number }[]>`
    INSERT INTO rescue_updates (report_id, author_id, kind, status_from, status_to, body, is_internal)
    VALUES (${u.reportId}, ${u.authorId}, ${u.kind}, ${u.from ?? null}, ${u.to ?? null}, ${u.body ?? null}, ${u.internal ?? false})
    RETURNING id`;
  return row.id;
}

function tellReporter(tx: Tx, r: ReportRow, status: RescueStatus, note: string | null) {
  return notify("rescue.status_changed", [r.reporter_id], {
    ref: r.reference_code,
    status: RESCUE_STATUS_LABELS[status],
    note: note ?? defaultNote(status),
  }, `/account/reports/${r.id}`, tx);
}

/** Tells the people who look after rescue reports what a rescuer did. */
async function tellTeam(tx: Tx, r: ReportRow, status: string, rescuer: SessionUser) {
  await notify("rescue.rescuer_update", await teamIds("rescues.view", tx), {
    ref: r.reference_code, status, rescuer: rescuer.fullName,
  }, `/admin/rescues/${r.id}`, tx);
}

function defaultNote(status: RescueStatus) {
  switch (status) {
    case "approved": return "Your report was verified and is waiting for a rescuer.";
    case "assigned": return "A rescuer has been assigned to your report.";
    case "accepted": return "The rescuer accepted the case.";
    case "in_progress": return "The rescuer is on the way or at the location.";
    case "resolved": return "The case is closed. Thank you for reporting.";
    case "unable_to_locate": return "The rescuer could not find the animal at the location.";
    default: return "";
  }
}

// ---------------------------------------------------------------------------
// Reporter
// ---------------------------------------------------------------------------

export async function submitRescueReport(input: Record<string, unknown>): Promise<ActionResult<{ id: number; ref: string }>> {
  const user = await requirePermission("reporting.create");
  const parsed = parseInput(reportSchema, input);
  if (!parsed.success) return parsed.result;
  const d = parsed.data;

  try {
    const area = await locateAdminArea(d.latitude, d.longitude);
    if (!area.provinceCode) {
      return fail("That location doesn't look like it's inside the Philippines. Move the pin onto land.", {
        latitude: "Choose a location inside the Philippines",
      });
    }
    const settings = await getSettings();
    const status: RescueStatus = settings["rescue.auto_approve"] ? "approved" : "pending";
    // Keep the barangay the user corrected, if it belongs to the detected city.
    const barangay =
      d.barangayCode && area.cityCode && d.barangayCode.startsWith(area.cityCode.slice(0, 7)) ? d.barangayCode : area.barangayCode;

    const place = [area.cityName, area.provinceName].filter(Boolean).join(", ");
    const report = await sql.begin(async (tx) => {
      await takeTurns(tx, `rescue-report:${user.id}`);
      const already = await findRepeatRescueReport({ reporterId: user.id, animalType: d.animalType, situation: d.situation, latitude: d.latitude, longitude: d.longitude }, tx);
      if (already) {
        throw refuse(`You already reported this animal (${already}). Open it from My rescue reports to add details or photos instead of reporting it again.`);
      }
      const [r] = await tx<{ id: number; reference_code: string }[]>`
        INSERT INTO rescue_reports (reporter_id, animal_type, species_id, situation, urgency, animal_count, description,
          latitude, longitude, address, landmark, region_code, province_code, city_code, barangay_code,
          contact_name, contact_phone, status)
        VALUES (${user.id}, ${d.animalType}, ${d.animalType === "wildlife" ? (d.speciesId ?? null) : null}, ${d.situation},
          ${d.urgency}, ${d.animalCount}, ${d.description}, ${d.latitude}, ${d.longitude}, ${d.address}, ${d.landmark},
          ${area.regionCode}, ${area.provinceCode}, ${area.cityCode}, ${barangay}, ${d.contactName}, ${d.contactPhone}, ${status})
        RETURNING id, reference_code`;
      await addUpdate(tx, { reportId: r.id, authorId: user.id, kind: "created", to: status, body: "Report submitted." });
      await claimAttachments(d.photoIds, "rescue_report", r.id, user.id, tx);
      await detectRescueDuplicates({
        reportId: r.id,
        radiusM: settings["duplicates.rescue_radius_m"],
        hours: settings["duplicates.rescue_hours"],
      }, tx);
      await notify("rescue.submitted", await teamIds("rescues.view", tx), {
        ref: r.reference_code,
        animal: RESCUE_ANIMAL_TYPES[d.animalType],
        place,
        urgency: URGENCY_LABELS[d.urgency],
      }, `/admin/rescues/${r.id}`, tx);
      return r;
    });

    await audit({
      actor: user,
      action: "rescue.submitted",
      entityType: "rescue_report",
      entityId: report.id,
      summary: `Submitted rescue report ${report.reference_code} (${RESCUE_ANIMAL_TYPES[d.animalType]}, ${place})`,
    });
    return {
      ok: true,
      message: `Report ${report.reference_code} submitted. We'll notify you as it moves along.`,
      data: { id: report.id, ref: report.reference_code },
      redirect: `/account/reports/${report.id}`,
    };
  } catch (err) {
    return unexpected(err, "submitRescueReport");
  }
}

export async function cancelRescueReport(reportId: number, reason: string): Promise<ActionResult> {
  const user = await requireUser();
  const note = reason.trim().slice(0, 500) || "Cancelled by the reporter.";
  const r = await sql.begin(async (tx) => {
    const r = await holdReport(tx, reportId);
    if (r.reporter_id !== user.id) throw refuse("Report not found.");
    if (r.status === "cancelled") throw conflict("This report is already cancelled.");
    if (["assigned", "accepted", "in_progress"].includes(r.status)) {
      throw conflict("This report can no longer be cancelled because a rescuer is already handling it. Add a note instead.");
    }
    if (!["pending", "approved"].includes(r.status)) throw conflict(`This report is already ${statusLabel(r.status)}, so it can't be cancelled.`);
    await tx`UPDATE rescue_reports SET status = 'cancelled', status_reason = ${note} WHERE id = ${r.id}`;
    await addUpdate(tx, { reportId: r.id, authorId: user.id, kind: "status", from: r.status, to: "cancelled", body: note });
    return r;
  });
  await audit({ actor: user, action: "rescue.cancelled", entityType: "rescue_report", entityId: r.id, summary: `Cancelled rescue report ${r.reference_code}` });
  return { ok: true, message: `Report ${r.reference_code} was cancelled.` };
}

/** Reporter or case handler adds information (and photos) to the timeline. */
export async function addRescueNote(input: Record<string, unknown>): Promise<ActionResult> {
  const user = await requireUser();
  const parsed = parseInput(
    z.object({
      reportId: z.coerce.number().int().positive(),
      body: requiredText("Note", 2000, 3),
      internal: z.preprocess((v) => v === "on", z.boolean()),
      photoIds: idList,
    }),
    input,
  );
  if (!parsed.success) return parsed.result;
  const d = parsed.data;
  const r = await loadReport(d.reportId);
  if (!r) return fail("Report not found.");
  const isReporter = r.reporter_id === user.id;
  const isHandler = can(user, "rescues.edit") || (can(user, "cases.edit") && r.assigned_rescuer_id === user.id);
  if (!isReporter && !isHandler) return fail("You can't add notes to this report.");
  if (["rejected", "cancelled"].includes(r.status) && !isHandler) return fail("This report is closed.");

  try {
    await sql.begin(async (tx) => {
      const updateId = await addUpdate(tx, {
        reportId: r.id, authorId: user.id, kind: "note", body: d.body, internal: isHandler && d.internal,
      });
      await claimAttachments(d.photoIds, "rescue_update", updateId, user.id, tx);
      await tx`UPDATE rescue_reports SET updated_at = now() WHERE id = ${r.id}`;
      if (isReporter && r.assigned_rescuer_id) {
        await notify("rescue.status_changed", [r.assigned_rescuer_id], {
          ref: r.reference_code, status: "new information from the reporter", note: d.body.slice(0, 140),
        }, `/rescuer/cases/${r.id}`, tx);
      }
    });
    return { ok: true, message: "Note added to the case." };
  } catch (err) {
    return unexpected(err, "addRescueNote");
  }
}

// ---------------------------------------------------------------------------
// Administration
// ---------------------------------------------------------------------------

export async function reviewRescueReport(input: Record<string, unknown>): Promise<ActionResult> {
  const admin = await requirePermission("rescues.approve");
  const parsed = parseInput(
    z.object({
      reportId: z.coerce.number().int().positive(),
      decision: z.enum(["approve", "reject"], { error: "Choose approve or reject" }),
      urgency: z.preprocess((v) => (v === "" ? undefined : v), enumOf(URGENCY_LABELS).optional()),
      note: optionalText(1000),
    }),
    input,
  );
  if (!parsed.success) return parsed.result;
  const d = parsed.data;
  if (d.decision === "reject" && !d.note) return fail("Explain why the report is rejected so the reporter can fix it.", { note: "A reason is required" });

  const to: RescueStatus = d.decision === "approve" ? "approved" : "rejected";
  const r = await sql.begin(async (tx) => {
    const r = await holdReport(tx, d.reportId);
    if (r.status !== "pending") throw conflict(`${r.reference_code} is already ${statusLabel(r.status)}.`);
    await tx`
      UPDATE rescue_reports SET status = ${to}, status_reason = ${to === "rejected" ? d.note : null},
             urgency = coalesce(${d.urgency ?? null}, urgency), reviewed_by = ${admin.id}, reviewed_at = now()
       WHERE id = ${r.id}`;
    await addUpdate(tx, { reportId: r.id, authorId: admin.id, kind: "status", from: r.status, to, body: d.note });
    await tellReporter(tx, r, to, d.note);
    return r;
  });
  await audit({ actor: admin, action: `rescue.${to}`, entityType: "rescue_report", entityId: r.id, summary: `${to === "approved" ? "Approved" : "Rejected"} rescue report ${r.reference_code}`, details: { note: d.note } });
  return { ok: true, message: to === "approved" ? `${r.reference_code} approved. Assign a rescuer next.` : `${r.reference_code} rejected. The reporter was notified.` };
}

export async function assignRescuer(input: Record<string, unknown>): Promise<ActionResult> {
  const admin = await requirePermission("rescues.approve");
  const parsed = parseInput(
    z.object({ reportId: z.coerce.number().int().positive(), rescuerId: z.string().uuid("Choose a rescuer"), note: optionalText(500) }),
    input,
  );
  if (!parsed.success) return parsed.result;
  const d = parsed.data;
  const { r, rescuer } = await sql.begin(async (tx) => {
    const r = await holdReport(tx, d.reportId);
    if (!["pending", "approved", "assigned", "accepted"].includes(r.status)) {
      throw conflict(`${r.reference_code} is ${statusLabel(r.status)}, so it can't be given to another rescuer.`);
    }
    const [rescuer] = await tx<{ id: string; full_name: string }[]>`
      SELECT id, full_name FROM users WHERE id = ${d.rescuerId} AND role = 'rescuer' AND status = 'active'`;
    if (!rescuer) throw refuse("That rescuer account isn't active.", { rescuerId: "Choose an active rescuer" });
    const previous = r.assigned_rescuer_id;
    if (previous === rescuer.id) throw conflict(`${r.reference_code} is already assigned to ${rescuer.full_name}.`);
    await tx`
      UPDATE rescue_reports SET status = 'assigned', assigned_rescuer_id = ${rescuer.id}, assigned_by = ${admin.id},
             assigned_at = now(), accepted_at = NULL, started_at = NULL,
             reviewed_by = coalesce(reviewed_by, ${admin.id}), reviewed_at = coalesce(reviewed_at, now())
       WHERE id = ${r.id}`;
    await addUpdate(tx, {
      reportId: r.id, authorId: admin.id, kind: "assignment", from: r.status, to: "assigned",
      body: `${previous ? "Reassigned" : "Assigned"} to ${rescuer.full_name}.${d.note ? ` ${d.note}` : ""}`,
    });
    await notify("rescue.assigned", [rescuer.id], {
      ref: r.reference_code, animal: RESCUE_ANIMAL_TYPES[r.animal_type], place: r.place, urgency: URGENCY_LABELS[r.urgency as keyof typeof URGENCY_LABELS],
    }, `/rescuer/cases/${r.id}`, tx);
    if (r.status !== "assigned") await tellReporter(tx, r, "assigned", null);
    return { r, rescuer };
  });
  await audit({ actor: admin, action: "rescue.assigned", entityType: "rescue_report", entityId: r.id, summary: `Assigned ${r.reference_code} to ${rescuer.full_name}` });
  return { ok: true, message: `${r.reference_code} assigned to ${rescuer.full_name}.` };
}

export async function adminSetRescueStatus(input: Record<string, unknown>): Promise<ActionResult> {
  const admin = await requirePermission("rescues.edit");
  const parsed = parseInput(
    z.object({
      reportId: z.coerce.number().int().positive(),
      status: z.enum(["approved", "cancelled", "resolved", "unable_to_locate"], { error: "Choose a status" }),
      note: requiredText("Reason", 1000, 3),
    }),
    input,
  );
  if (!parsed.success) return parsed.result;
  const d = parsed.data;
  const reopen = d.status === "approved";
  const r = await sql.begin(async (tx) => {
    const r = await holdReport(tx, d.reportId);
    if (r.status === d.status) throw conflict(`${r.reference_code} is already ${statusLabel(r.status)}.`);
    await tx`
      UPDATE rescue_reports SET status = ${d.status}, status_reason = ${d.note},
             assigned_rescuer_id = CASE WHEN ${reopen} THEN NULL ELSE assigned_rescuer_id END,
             resolved_at = CASE WHEN ${d.status} IN ('resolved', 'unable_to_locate') THEN now() WHEN ${reopen} THEN NULL ELSE resolved_at END
       WHERE id = ${r.id}`;
    await addUpdate(tx, { reportId: r.id, authorId: admin.id, kind: "status", from: r.status, to: d.status, body: d.note });
    await tellReporter(tx, r, d.status, d.note);
    return r;
  });
  await audit({ actor: admin, action: "rescue.status_set", entityType: "rescue_report", entityId: r.id, summary: `Set ${r.reference_code} to ${RESCUE_STATUS_LABELS[d.status]}`, details: { from: r.status, note: d.note } });
  return { ok: true, message: `${r.reference_code} is now ${statusLabel(d.status)}.` };
}

// ---------------------------------------------------------------------------
// Rescuer
// ---------------------------------------------------------------------------

const RESPONSES = {
  accept: { from: ["assigned"], to: "accepted" },
  decline: { from: ["assigned", "accepted"], to: "approved" },
  start: { from: ["assigned", "accepted"], to: "in_progress" },
  unable: { from: ["accepted", "in_progress"], to: "unable_to_locate" },
} as const;

/** The report, held for this change, if it is still this rescuer's case. */
async function holdOwnCase(tx: Tx, rescuer: SessionUser, reportId: number) {
  const r = await holdReport(tx, reportId);
  if (r.assigned_rescuer_id !== rescuer.id) throw conflict("This case isn't assigned to you.");
  return r;
}

export async function rescuerRespond(input: Record<string, unknown>): Promise<ActionResult> {
  const rescuer = await requirePermission("cases.edit");
  const parsed = parseInput(
    z.object({
      reportId: z.coerce.number().int().positive(),
      response: z.enum(["accept", "decline", "start", "unable"]),
      note: optionalText(1000),
    }),
    input,
  );
  if (!parsed.success) return parsed.result;
  const d = parsed.data;
  if ((d.response === "decline" || d.response === "unable") && !d.note) {
    return fail("Add a short note so the team knows what happened.", { note: "A note is required" });
  }
  const rule = RESPONSES[d.response];
  const to = rule.to as RescueStatus;
  const r = await sql.begin(async (tx) => {
    const r = await holdOwnCase(tx, rescuer, d.reportId);
    if (!(rule.from as readonly string[]).includes(r.status)) {
      throw conflict(`You can't do that while the case is ${statusLabel(r.status)}.`);
    }
    await tx`
      UPDATE rescue_reports SET status = ${to},
        accepted_at = CASE WHEN ${to} = 'accepted' THEN now() ELSE accepted_at END,
        started_at = CASE WHEN ${to} = 'in_progress' THEN now() ELSE started_at END,
        resolved_at = CASE WHEN ${to} = 'unable_to_locate' THEN now() ELSE resolved_at END,
        assigned_rescuer_id = CASE WHEN ${d.response} = 'decline' THEN NULL ELSE assigned_rescuer_id END,
        status_reason = CASE WHEN ${to} = 'unable_to_locate' THEN ${d.note} ELSE status_reason END
      WHERE id = ${r.id}`;
    await addUpdate(tx, {
      reportId: r.id, authorId: rescuer.id, kind: "status", from: r.status, to,
      body: d.response === "decline" ? `Declined by ${rescuer.fullName}: ${d.note}` : d.note,
    });
    if (d.response !== "decline") await tellReporter(tx, r, to, d.response === "unable" ? d.note : null);
    await tellTeam(tx, r, d.response === "decline" ? "back in the queue (declined)" : statusLabel(to), rescuer);
    return r;
  });
  await audit({ actor: rescuer, action: `rescue.${d.response}`, entityType: "rescue_report", entityId: r.id, summary: `${rescuer.fullName} marked ${r.reference_code} as ${d.response === "decline" ? "declined" : statusLabel(to)}` });
  const messages = {
    accept: "Case accepted. The reporter has been told help is coming.",
    decline: "Case returned to the queue for reassignment.",
    start: "Marked as in progress.",
    unable: "Case closed as unable to locate.",
  };
  return { ok: true, message: messages[d.response], redirect: d.response === "decline" ? "/rescuer/cases" : undefined };
}

export async function rescuerResolve(input: Record<string, unknown>): Promise<ActionResult> {
  const rescuer = await requirePermission("cases.edit");
  const parsed = parseInput(
    z.object({
      reportId: z.coerce.number().int().positive(),
      outcome: enumOf(RESCUE_OUTCOME_LABELS, "an outcome"),
      notes: requiredText("What happened", 2000, 10),
      shelterId: z.preprocess((v) => (v === "" ? undefined : v), z.string().uuid().optional()),
      serviceId: z.preprocess((v) => (v === "" ? undefined : v), z.coerce.number().int().positive().optional()),
      photoIds: idList,
    }),
    input,
  );
  if (!parsed.success) return parsed.result;
  const d = parsed.data;
  if (d.outcome === "taken_to_shelter" && !d.shelterId) return fail("Choose the shelter the animal was taken to.", { shelterId: "Choose a shelter" });
  if (d.outcome === "referred_to_vet" && !d.serviceId) return fail("Choose the clinic the animal was referred to.", { serviceId: "Choose a clinic" });
  try {
    const r = await sql.begin(async (tx) => {
      const r = await holdOwnCase(tx, rescuer, d.reportId);
      if (!["accepted", "in_progress", "assigned"].includes(r.status)) throw conflict(`This case is already ${statusLabel(r.status)}.`);
      await tx`
        UPDATE rescue_reports SET status = 'resolved', outcome = ${d.outcome}, outcome_notes = ${d.notes},
               outcome_shelter_id = ${d.shelterId ?? null}, outcome_service_id = ${d.serviceId ?? null},
               resolved_at = now(), started_at = coalesce(started_at, now()), accepted_at = coalesce(accepted_at, now())
         WHERE id = ${r.id}`;
      const updateId = await addUpdate(tx, {
        reportId: r.id, authorId: rescuer.id, kind: "outcome", from: r.status, to: "resolved",
        body: `Outcome: ${RESCUE_OUTCOME_LABELS[d.outcome]}. ${d.notes}`,
      });
      await claimAttachments(d.photoIds, "rescue_update", updateId, rescuer.id, tx);
      await tellReporter(tx, r, "resolved", `Outcome: ${RESCUE_OUTCOME_LABELS[d.outcome]}.`);
      await tellTeam(tx, r, "resolved", rescuer);
      return r;
    });
    await audit({ actor: rescuer, action: "rescue.resolved", entityType: "rescue_report", entityId: r.id, summary: `${rescuer.fullName} resolved ${r.reference_code}: ${RESCUE_OUTCOME_LABELS[d.outcome]}` });
    return { ok: true, message: `${r.reference_code} resolved. Thank you for the rescue!` };
  } catch (err) {
    return unexpected(err, "rescuerResolve");
  }
}

/** Duplicate review: point one report at the original and close it. */
export async function markRescueDuplicate(reportId: number, originalId: number): Promise<ActionResult> {
  const admin = await requirePermission("rescues.approve");
  if (reportId === originalId) return fail("Choose a different report as the original.");
  const { r, original } = await sql.begin(async (tx) => {
    // Always in the same order, so merging A into B and B into A at once can't block each other.
    await tx`SELECT 1 FROM rescue_reports WHERE id IN (${reportId}, ${originalId}) ORDER BY id FOR UPDATE`;
    const [r, original] = [await loadReport(reportId, tx), await loadReport(originalId, tx)];
    if (!r || !original) throw refuse("Report not found.");
    if (["cancelled", "rejected"].includes(r.status)) throw conflict(`${r.reference_code} is already ${statusLabel(r.status)}.`);
    if (["cancelled", "rejected"].includes(original.status)) {
      throw conflict(`${original.reference_code} is ${statusLabel(original.status)}, so it can't take over another report.`);
    }
    await tx`
      UPDATE rescue_reports SET duplicate_of = ${original.id}, status = 'cancelled',
             status_reason = ${`Duplicate of ${original.reference_code}`}
       WHERE id = ${r.id}`;
    await addUpdate(tx, { reportId: r.id, authorId: admin.id, kind: "status", from: r.status, to: "cancelled", body: `Merged into ${original.reference_code}, which covers the same animal.` });
    await tx`
      UPDATE duplicate_candidates SET status = 'merged', resolved_by = ${admin.id}, resolved_at = now()
       WHERE entity_type = 'rescue_report' AND record_a = ${Math.min(r.id, original.id)} AND record_b = ${Math.max(r.id, original.id)}`;
    await tellReporter(tx, r, "cancelled", `Another person reported the same animal (${original.reference_code}). Rescuers are handling it there.`);
    return { r, original };
  });
  await audit({ actor: admin, action: "rescue.merged", entityType: "rescue_report", entityId: r.id, summary: `Merged ${r.reference_code} into ${original.reference_code}` });
  return { ok: true, message: `${r.reference_code} merged into ${original.reference_code}.` };
}

/** Data for /admin/rescues. */
export async function adminList(sp: Record<string, string | undefined>) {
  const GROUPS: Record<string, string[]> = {
    pending: ["pending"],
    approved: ["approved"],
    open: ["assigned", "accepted", "in_progress"],
    assigned: ["assigned"],
    resolved: ["resolved"],
    closed: ["unable_to_locate", "rejected", "cancelled"],
  };
  const p = readListParams(sp, { sorts: ["created", "urgency", "updated"] as const, defaultSort: "created" });
  const status = p.get("status");
  const urgency = p.get("urgency");
  const animal = p.get("animal");
  const province = p.get("province");
  const pattern = p.q ? likePattern(p.q) : null;
  const statuses = status && GROUPS[status] ? GROUPS[status] : null;

  const where = sql`
    TRUE
    ${statuses ? sql`AND r.status = ANY(${statuses})` : sql``}
    ${urgency && urgency in URGENCY_LABELS ? sql`AND r.urgency = ${urgency}` : sql``}
    ${animal && animal in RESCUE_ANIMAL_TYPES ? sql`AND r.animal_type = ${animal}` : sql``}
    ${province ? sql`AND r.province_code = ${province}` : sql``}
    ${pattern ? sql`AND (r.reference_code ILIKE ${pattern} OR r.description ILIKE ${pattern} OR rep.full_name ILIKE ${pattern} OR r.contact_phone ILIKE ${pattern})` : sql``}`;
  const dir = p.dir === "asc" ? sql`ASC` : sql`DESC`;
  const order =
    p.sort === "urgency" ? sql`array_position(ARRAY['critical','high','medium','low']::text[], r.urgency) ${p.dir === "asc" ? sql`DESC` : sql`ASC`}, r.created_at DESC` :
    p.sort === "updated" ? sql`r.updated_at ${dir}` :
    sql`r.created_at ${dir}`;

  const [rows, [{ total }], counts, provinces] = await Promise.all([
    sql<{ id: number; reference_code: string; animal_type: string; situation: string; urgency: string; status: string; place: string | null; reporter: string; rescuer: string | null; created_at: Date; updated_at: Date }[]>`
      SELECT r.id, r.reference_code, r.animal_type, r.situation, r.urgency, r.status, concat_ws(', ', c.name, pr.name) AS place,
             rep.full_name AS reporter, res.full_name AS rescuer, r.created_at, r.updated_at
        FROM rescue_reports r
        JOIN users rep ON rep.id = r.reporter_id
        LEFT JOIN users res ON res.id = r.assigned_rescuer_id
        LEFT JOIN cities c ON c.code = r.city_code
        LEFT JOIN provinces pr ON pr.code = r.province_code
       WHERE ${where}
       ORDER BY ${order}
       LIMIT ${p.size} OFFSET ${p.offset}`,
    sql<{ total: number }[]>`SELECT count(*)::int AS total FROM rescue_reports r JOIN users rep ON rep.id = r.reporter_id WHERE ${where}`,
    sql<{ status: string; n: number }[]>`SELECT status, count(*)::int AS n FROM rescue_reports GROUP BY status`,
    listProvinces(),
  ]);
  return { rows, total, counts, provinces };
}

/** Data for /admin/rescues/[id]. */
export async function adminCase(id: number) {
  const r = await getRescueDetail(Number(id));
  if (!r) throw notFound();
  const [timeline, photos, rescuers, duplicates] = await Promise.all([
    getRescueTimeline(r.id, true),
    getReportPhotos(r.id),
    suggestRescuers(r.id),
    sql<{ other_id: number; other_ref: string; other_status: string; distance_m: number; score: number; reasons: string[]; other_created: Date }[]>`
      SELECT o.id AS other_id, o.reference_code AS other_ref, o.status AS other_status, d.distance_m, d.score, d.reasons, o.created_at AS other_created
        FROM duplicate_candidates d
        JOIN rescue_reports o ON o.id = CASE WHEN d.record_a = ${r.id} THEN d.record_b ELSE d.record_a END
       WHERE d.entity_type = 'rescue_report' AND d.status = 'pending' AND (d.record_a = ${r.id} OR d.record_b = ${r.id})`,
  ]);
  return { r, timeline, photos, rescuers, duplicates };
}
