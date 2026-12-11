import { z } from "zod";
import { conflict, fail, parseInput, refuse, unexpected, type ActionResult } from "@pawmap/shared/action";
import { can } from "@pawmap/shared/permissions";
import { claimAttachments } from "@/lib/attachments";
import { audit } from "@/lib/audit";
import { requirePermission, requireUser, type SessionUser } from "@/lib/auth";
import { LF_AGE_LABELS, LF_LOCATION_LABELS, LF_STATUS_LABELS, PET_TYPES, SEX_LABELS, SIZE_LABELS } from "@pawmap/shared/constants";
import { sql, takeTurns, type Tx } from "@/config/database";
import { locateAdminArea, listProvinces } from "@/lib/geo";
import { notify } from "@/lib/notify";
import { findMatches, getLostFound } from "@/database/queries/lostfound";
import { findRepeatLostFoundPost } from "@/lib/duplicates";
import { notFound } from "@/utils/http-error";
import { getSettings } from "@/lib/settings";
import { checkbox, enumOf, idList, latitude, longitude, optionalBool, optionalEnum, optionalText, pastDate, phoneNumber, requiredText } from "@pawmap/shared/validation";
import { likePattern, readListParams } from "@pawmap/shared/list-params";

const schema = z
  .object({
    kind: z.enum(["lost", "found"], { error: "Choose lost or found" }),
    petName: optionalText(80),
    animalType: enumOf(PET_TYPES, "the type of animal"),
    breed: optionalText(80),
    color: requiredText("Color", 80, 2),
    sex: enumOf(SEX_LABELS),
    size: optionalEnum(SIZE_LABELS),
    ageGroup: optionalEnum(LF_AGE_LABELS),
    marks: optionalText(300),
    hasCollar: optionalBool,
    microchipped: optionalBool,
    description: optionalText(1500),
    eventDate: pastDate("Date"),
    latitude,
    longitude,
    landmark: optionalText(200),
    barangayCode: optionalText(10),
    contactPhone: phoneNumber("Contact number"),
    showPhone: checkbox,
    currentLocation: optionalEnum(LF_LOCATION_LABELS),
    photoIds: idList,
  })
  .refine((v) => v.kind === "found" || v.petName, { path: ["petName"], message: "Add your pet's name so people can call out to them" });

type HeldPost = { id: number; reporter_id: string; kind: string; reference_code: string; status: keyof typeof LF_STATUS_LABELS };

/** The post as it is now, held until the transaction ends, so two changes at once take turns. */
async function holdPost(tx: Tx, id: number) {
  const [r] = await tx<HeldPost[]>`
    SELECT id, reporter_id, kind, reference_code, status FROM lost_found_reports WHERE id = ${id} FOR UPDATE`;
  if (!r) throw refuse("Post not found.");
  return r;
}

export async function createLostFoundReport(input: Record<string, unknown>): Promise<ActionResult> {
  const user = await requirePermission("posts.create");
  const parsed = parseInput(schema, input);
  if (!parsed.success) return parsed.result;
  const d = parsed.data;
  try {
    const area = await locateAdminArea(d.latitude, d.longitude);
    if (!area.provinceCode) return fail("Move the pin onto a location inside the Philippines.", { latitude: "Choose a location in the Philippines" });
    const settings = await getSettings();
    const status = settings["lostfound.require_review"] ? "pending" : "active";
    const barangay = d.barangayCode && area.cityCode && d.barangayCode.startsWith(area.cityCode.slice(0, 7)) ? d.barangayCode : area.barangayCode;
    const report = await sql.begin(async (tx) => {
      await takeTurns(tx, `lost-found:${user.id}`);
      const already = await findRepeatLostFoundPost({
        reporterId: user.id, kind: d.kind, animalType: d.animalType, petName: d.kind === "lost" ? d.petName : null,
        eventDate: d.eventDate, latitude: d.latitude, longitude: d.longitude,
      }, tx);
      if (already) {
        throw refuse(`You already posted this pet (${already}). You can follow it under My lost and found posts instead of posting it again.`);
      }
      const [r] = await tx<{ id: number; reference_code: string }[]>`
        INSERT INTO lost_found_reports (kind, reporter_id, pet_name, animal_type, breed, color, sex, size, age_group,
          distinguishing_marks, has_collar, microchipped, description, event_date, latitude, longitude, landmark,
          region_code, province_code, city_code, barangay_code, contact_phone, show_phone, current_location, status)
        VALUES (${d.kind}, ${user.id}, ${d.kind === "lost" ? d.petName : null}, ${d.animalType}, ${d.breed}, ${d.color},
          ${d.sex}, ${d.size}, ${d.ageGroup}, ${d.marks}, ${d.hasCollar}, ${d.microchipped}, ${d.description}, ${d.eventDate},
          ${d.latitude}, ${d.longitude}, ${d.landmark}, ${area.regionCode}, ${area.provinceCode}, ${area.cityCode}, ${barangay},
          ${d.contactPhone}, ${d.showPhone}, ${d.kind === "found" ? (d.currentLocation ?? "with_finder") : null}, ${status})
        RETURNING id, reference_code`;
      await claimAttachments(d.photoIds, "lost_found", r.id, user.id, tx);
      return r;
    });
    await audit({
      actor: user, action: "lostfound.created", entityType: "lost_found", entityId: report.id,
      summary: `Posted ${d.kind} ${PET_TYPES[d.animalType].toLowerCase()} report ${report.reference_code}`,
    });
    return {
      ok: true,
      message: status === "pending"
        ? `Posted as ${report.reference_code}. It goes public once a moderator checks it, usually within a few hours.`
        : `Posted as ${report.reference_code}.`,
      redirect: `/lost-found/${report.id}`,
    };
  } catch (err) {
    return unexpected(err, "createLostFoundReport");
  }
}

export async function closeLostFoundReport(id: number, outcome: "reunited" | "closed"): Promise<ActionResult> {
  const user = await requireUser();
  const r = await sql.begin(async (tx) => {
    const r = await holdPost(tx, id);
    if (r.reporter_id !== user.id && !can(user, "lostfound.approve")) throw refuse("Post not found.");
    if (!["active", "pending"].includes(r.status)) throw conflict("This post is already closed.");
    await tx`UPDATE lost_found_reports SET status = ${outcome}, resolved_at = now() WHERE id = ${r.id}`;
    return r;
  });
  await audit({ actor: user, action: `lostfound.${outcome}`, entityType: "lost_found", entityId: r.id, summary: `Marked ${r.reference_code} as ${outcome}` });
  return { ok: true, message: outcome === "reunited" ? "Wonderful news! The post is marked as reunited." : "The post is closed and hidden from the map." };
}

export async function sendLostFoundContact(input: Record<string, unknown>): Promise<ActionResult> {
  const user = await requirePermission("posts.create");
  const parsed = parseInput(
    z.object({
      reportId: z.coerce.number().int().positive(),
      message: requiredText("Message", 1000, 10),
      contactInfo: requiredText("How to reach you", 160, 5),
    }),
    input,
  );
  if (!parsed.success) return parsed.result;
  const d = parsed.data;
  await sql.begin(async (tx) => {
    await takeTurns(tx, `lost-found-contact:${user.id}`);
    const r = await holdPost(tx, d.reportId);
    if (r.status !== "active") throw conflict("This post is no longer active.");
    if (r.reporter_id === user.id) throw refuse("This is your own post.");
    const [{ n, again }] = await tx<{ n: number; again: boolean }[]>`
      SELECT count(*)::int AS n, coalesce(bool_or(to_report_id = ${r.id} AND message = ${d.message}), false) AS again
        FROM lost_found_contacts WHERE sender_id = ${user.id} AND created_at > now() - interval '1 day'`;
    if (again) throw refuse("You already sent this message.");
    if (n >= 10) throw refuse("You've sent many messages today. Please try again tomorrow.");
    await tx`
      INSERT INTO lost_found_contacts (to_report_id, sender_id, message, contact_info)
      VALUES (${r.id}, ${user.id}, ${d.message}, ${d.contactInfo})`;
    await notify("lostfound.contact", [r.reporter_id], { ref: r.reference_code, sender: user.fullName, message: d.message.slice(0, 160) }, `/lost-found/${r.id}`, tx);
  });
  return { ok: true, message: "Message sent. The person who posted will see your contact details." };
}

export async function moderateLostFound(input: Record<string, unknown>): Promise<ActionResult> {
  const moderator = await requirePermission("lostfound.approve");
  const parsed = parseInput(
    z.object({
      reportId: z.coerce.number().int().positive(),
      decision: z.enum(["approve", "reject", "close"]),
      reason: optionalText(500),
    }),
    input,
  );
  if (!parsed.success) return parsed.result;
  const d = parsed.data;
  if (d.decision !== "approve" && !d.reason) return fail("Give a short reason for the person who posted.", { reason: "A reason is required" });
  const to = d.decision === "approve" ? "active" : d.decision === "reject" ? "rejected" : "closed";
  const r = await sql.begin(async (tx) => {
    const r = await holdPost(tx, d.reportId);
    if (r.status === to) throw conflict(`${r.reference_code} is already ${LF_STATUS_LABELS[to].toLowerCase()}.`);
    await tx`
      UPDATE lost_found_reports SET status = ${to}, status_reason = ${d.reason}, reviewed_by = ${moderator.id}, reviewed_at = now(),
             resolved_at = CASE WHEN ${to} = 'closed' THEN now() WHEN ${to} = 'active' THEN NULL ELSE resolved_at END
       WHERE id = ${r.id}`;
    await notify("lostfound.status", [r.reporter_id], {
      kind: r.kind, ref: r.reference_code, status: LF_STATUS_LABELS[to].toLowerCase(),
      note: d.reason ?? "It's now visible on the map and in search.",
    }, `/lost-found/${r.id}`, tx);
    return r;
  });
  await audit({ actor: moderator, action: `lostfound.${to}`, entityType: "lost_found", entityId: r.id, summary: `Set lost and found post ${r.reference_code} to ${to}`, details: { reason: d.reason } });
  return { ok: true, message: `${r.reference_code} ${to === "active" ? "approved and published" : to}.` };
}

/**
 * Data for /lost-found/[id]. Unreviewed or rejected posts are visible only to
 * their author and the people who look after lost and found. Other viewers get
 * the location rounded to the public precision and the phone number only when
 * the author chose to show it.
 */
export async function detail(id: number, user: SessionUser | null) {
  const r = await getLostFound(id);
  if (!r) throw notFound("Post not found");
  const isOwner = user?.id === r.reporter_id;
  const isModerator = can(user, "lostfound.view");
  if (["pending", "rejected"].includes(r.status) && !isOwner && !isModerator) throw notFound("Post not found");
  const settings = await getSettings();
  const approx = settings["privacy.public_location_precision_m"];
  const report = { ...r };
  if (!isOwner && !isModerator) {
    const step = Math.max(0.0005, approx / 111_000);
    report.latitude = Math.round(r.latitude / step) * step;
    report.longitude = Math.round(r.longitude / step) * step;
    if (!r.show_phone) report.contact_phone = null;
  }
  const [matches, responses] = await Promise.all([
    isOwner || isModerator ? findMatches(r.id) : Promise.resolve([]),
    isOwner || isModerator
      ? sql<{ id: number; message: string; contact_info: string; created_at: Date; sender: string }[]>`
          SELECT c.id, c.message, c.contact_info, c.created_at, u.full_name AS sender
            FROM lost_found_contacts c JOIN users u ON u.id = c.sender_id
           WHERE c.to_report_id = ${r.id} ORDER BY c.created_at DESC`
      : Promise.resolve([]),
  ]);
  return { report, isOwner, isModerator, canClose: isOwner || can(user, "lostfound.approve"), matches, responses, approx };
}

/** Data for /(site)/lost-found. */
export async function list(sp: Record<string, string | undefined>) {
  const p = readListParams(sp, { sorts: ["recent"] as const, defaultSort: "recent", sizes: [24, 48] });
  const kind = p.get("kind");
  const type = p.get("type");
  const province = p.get("province");
  const pattern = p.q ? likePattern(p.q) : null;

  const where = sql`
    l.status = 'active'
    ${kind === "lost" || kind === "found" ? sql`AND l.kind = ${kind}` : sql``}
    ${type && type in PET_TYPES ? sql`AND l.animal_type = ${type}` : sql``}
    ${province ? sql`AND l.province_code = ${province}` : sql``}
    ${pattern ? sql`AND (l.pet_name ILIKE ${pattern} OR l.breed ILIKE ${pattern} OR l.color ILIKE ${pattern} OR l.distinguishing_marks ILIKE ${pattern} OR l.reference_code ILIKE ${pattern})` : sql``}`;

  const [rows, [{ total, lost, found }], provinces, [{ n: filtered }]] = await Promise.all([
    sql<{ id: number; kind: string; pet_name: string | null; animal_type: string; breed: string | null; color: string; event_date: string; place: string | null; photo: string | null }[]>`
      SELECT l.id, l.kind, l.pet_name, l.animal_type, l.breed, l.color, l.event_date::text,
             concat_ws(', ', c.name, pr.name) AS place,
             (SELECT a.id::text FROM attachments a WHERE a.entity_type = 'lost_found' AND a.entity_id = l.id::text ORDER BY a.sort_order LIMIT 1) AS photo
        FROM lost_found_reports l
        LEFT JOIN cities c ON c.code = l.city_code
        LEFT JOIN provinces pr ON pr.code = l.province_code
       WHERE ${where}
       ORDER BY l.event_date DESC, l.id DESC
       LIMIT ${p.size} OFFSET ${p.offset}`,
    sql<{ total: number; lost: number; found: number }[]>`
      SELECT count(*)::int AS total,
             count(*) FILTER (WHERE kind = 'lost')::int AS lost,
             count(*) FILTER (WHERE kind = 'found')::int AS found
        FROM lost_found_reports WHERE status = 'active'`,
    listProvinces(),
    sql<{ n: number }[]>`SELECT count(*)::int AS n FROM lost_found_reports l WHERE ${where}`,
  ]);
  return { rows, total, lost, found, provinces, filtered };
}

/** Data for /admin/lost-found. */
export async function adminList(sp: Record<string, string | undefined>) {
  const p = readListParams(sp, { sorts: ["created"] as const, defaultSort: "created" });
  const status = p.get("status");
  const kind = p.get("kind");
  const pattern = p.q ? likePattern(p.q) : null;
  const where = sql`
    TRUE
    ${status ? sql`AND l.status = ${status}` : sql``}
    ${kind === "lost" || kind === "found" ? sql`AND l.kind = ${kind}` : sql``}
    ${pattern ? sql`AND (l.reference_code ILIKE ${pattern} OR l.pet_name ILIKE ${pattern} OR l.color ILIKE ${pattern} OR u.full_name ILIKE ${pattern})` : sql``}`;
  const [rows, [{ total }], counts] = await Promise.all([
    sql<{ id: number; reference_code: string; kind: string; pet_name: string | null; animal_type: string; breed: string | null; color: string; status: string; event_date: string; created_at: Date; reporter: string; place: string | null; responses: number; photo: string | null }[]>`
      SELECT l.id, l.reference_code, l.kind, l.pet_name, l.animal_type, l.breed, l.color, l.status, l.event_date::text, l.created_at,
             u.full_name AS reporter, concat_ws(', ', c.name, pr.name) AS place,
             (SELECT count(*)::int FROM lost_found_contacts x WHERE x.to_report_id = l.id) AS responses,
             (SELECT a.id::text FROM attachments a WHERE a.entity_type = 'lost_found' AND a.entity_id = l.id::text ORDER BY a.sort_order LIMIT 1) AS photo
        FROM lost_found_reports l JOIN users u ON u.id = l.reporter_id
        LEFT JOIN cities c ON c.code = l.city_code LEFT JOIN provinces pr ON pr.code = l.province_code
       WHERE ${where}
       ORDER BY (l.status = 'pending') DESC, l.created_at DESC
       LIMIT ${p.size} OFFSET ${p.offset}`,
    sql<{ total: number }[]>`SELECT count(*)::int AS total FROM lost_found_reports l JOIN users u ON u.id = l.reporter_id WHERE ${where}`,
    sql<{ status: string; n: number }[]>`SELECT status, count(*)::int AS n FROM lost_found_reports GROUP BY status`,
  ]);
  return { rows, total, counts };
}
