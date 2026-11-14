import { z } from "zod";
import { fail, parseInput, unexpected, type ActionResult } from "@pawmap/shared/action";
import { audit } from "@/lib/audit";
import { requireUser, type SessionUser } from "@/lib/auth";
import { hashPassword, verifyPassword } from "@/lib/auth/password";
import { revokeUserSessions } from "@/lib/auth/session";
import { sql } from "@/config/database";
import { optionalPhone, password, requiredText } from "@pawmap/shared/validation";
import { getReportPhotos, getRescueDetail, getRescueTimeline } from "@/database/queries/rescues";
import { notFound } from "@/utils/http-error";
import { deleteAttachment, saveSquareImage } from "../files/files.service";

/** Sets the account's profile photo (cropped to a circle in the browser). */
export async function setAvatar(user: SessionUser, fileName: string, data: Buffer): Promise<ActionResult<{ url: string }>> {
  const saved = await saveSquareImage(user, "user_avatar", user.id, fileName, data);
  const [prev] = await sql<{ avatar_id: string | null }[]>`SELECT avatar_id::text FROM users WHERE id = ${user.id}`;
  await sql`UPDATE users SET avatar_id = ${saved.id} WHERE id = ${user.id}`;
  if (prev?.avatar_id) await deleteAttachment(prev.avatar_id);
  await audit({ actor: user, action: "account.photo_updated", entityType: "user", entityId: user.id, summary: "Changed profile photo" });
  return { ok: true, message: "Profile photo updated.", data: { url: saved.url } };
}

/** Removes the profile photo; the account's initials show instead. */
export async function removeAvatar(): Promise<ActionResult> {
  const user = await requireUser();
  const [prev] = await sql<{ avatar_id: string | null }[]>`SELECT avatar_id::text FROM users WHERE id = ${user.id}`;
  if (!prev?.avatar_id) return { ok: true, message: "There is no profile photo to remove." };
  await sql`UPDATE users SET avatar_id = NULL WHERE id = ${user.id}`;
  await deleteAttachment(prev.avatar_id);
  await audit({ actor: user, action: "account.photo_removed", entityType: "user", entityId: user.id, summary: "Removed profile photo" });
  return { ok: true, message: "Profile photo removed." };
}

export async function updateProfile(input: Record<string, unknown>): Promise<ActionResult> {
  const user = await requireUser();
  const parsed = parseInput(
    z.object({
      fullName: requiredText("Full name", 120, 2),
      phone: optionalPhone("Mobile number"),
      notifyEmail: z.preprocess((v) => v === "on", z.boolean()),
    }),
    input,
  );
  if (!parsed.success) return parsed.result;
  const d = parsed.data;
  try {
    await sql`UPDATE users SET full_name = ${d.fullName}, phone = ${d.phone}, notify_email = ${d.notifyEmail} WHERE id = ${user.id}`;
    await audit({ actor: user, action: "account.profile_updated", entityType: "user", entityId: user.id, summary: "Updated profile details" });
    return { ok: true, message: "Profile saved." };
  } catch (err) {
    return unexpected(err, "updateProfile");
  }
}

export async function changePassword(input: Record<string, unknown>): Promise<ActionResult> {
  const user = await requireUser();
  const parsed = parseInput(
    z
      .object({ current: z.string().min(1, "Enter your current password"), password, confirm: z.string() })
      .refine((v) => v.password === v.confirm, { path: ["confirm"], message: "Passwords don't match" })
      .refine((v) => v.password !== v.current, { path: ["password"], message: "Choose a password you haven't used here" }),
    input,
  );
  if (!parsed.success) return parsed.result;
  const [row] = await sql<{ password_hash: string }[]>`SELECT password_hash FROM users WHERE id = ${user.id}`;
  if (!row || !(await verifyPassword(parsed.data.current, row.password_hash))) {
    return fail("Your current password is incorrect.", { current: "Incorrect password" });
  }
  await sql`UPDATE users SET password_hash = ${await hashPassword(parsed.data.password)}, must_change_password = false WHERE id = ${user.id}`;
  await revokeUserSessions(user.id, true);
  await audit({ actor: user, action: "account.password_changed", entityType: "user", entityId: user.id, summary: "Changed password and signed out other devices" });
  return { ok: true, message: "Password changed. Other devices were signed out." };
}

export async function signOutOtherDevices(): Promise<ActionResult> {
  const user = await requireUser();
  await revokeUserSessions(user.id, true);
  await audit({ actor: user, action: "account.sessions_revoked", entityType: "user", entityId: user.id, summary: "Signed out of other devices" });
  return { ok: true, message: "Signed out of all other devices." };
}

export async function markAllNotificationsRead(): Promise<ActionResult> {
  const user = await requireUser();
  await sql`UPDATE notifications SET read_at = now() WHERE user_id = ${user.id} AND read_at IS NULL`;
  return { ok: true, message: "All notifications marked as read." };
}

export async function deleteReadNotifications(): Promise<ActionResult> {
  const user = await requireUser();
  const result = await sql`DELETE FROM notifications WHERE user_id = ${user.id} AND read_at IS NOT NULL`;
  return { ok: true, message: result.count ? `Cleared ${result.count} read notifications.` : "There were no read notifications to clear." };
}

/** Data for /(site)/account. */
export async function overview(user: SessionUser) {
  const [reports, posts, applications] = await Promise.all([
    sql<{ id: number; reference_code: string; animal_type: string; status: string; updated_at: Date; place: string | null }[]>`
      SELECT r.id, r.reference_code, r.animal_type, r.status, r.updated_at, c.name AS place
        FROM rescue_reports r LEFT JOIN cities c ON c.code = r.city_code
       WHERE r.reporter_id = ${user.id} ORDER BY r.updated_at DESC LIMIT 4`,
    sql<{ id: number; reference_code: string; kind: string; pet_name: string | null; animal_type: string; status: string; created_at: Date }[]>`
      SELECT id, reference_code, kind, pet_name, animal_type, status, created_at FROM lost_found_reports
       WHERE reporter_id = ${user.id} ORDER BY created_at DESC LIMIT 3`,
    sql<{ id: number; reference_code: string; status: string; animal_name: string; shelter_name: string; updated_at: Date }[]>`
      SELECT a.id, a.reference_code, a.status, sa.name AS animal_name, s.name AS shelter_name, a.updated_at
        FROM adoption_applications a JOIN shelter_animals sa ON sa.id = a.animal_id JOIN shelters s ON s.id = a.shelter_id
       WHERE a.applicant_id = ${user.id} ORDER BY a.updated_at DESC LIMIT 3`,
  ]);
  return { reports, posts, applications };
}

/** Data for /(site)/account/applications. */
export async function applications(user: SessionUser) {
  const rows = await sql<{ id: number; reference_code: string; status: string; status_note: string | null; created_at: Date; updated_at: Date; listing_id: number; animal_name: string; animal_type: string; shelter_name: string; photo: string | null }[]>`
    SELECT a.id, a.reference_code, a.status, a.status_note, a.created_at, a.updated_at, a.listing_id,
           sa.name AS animal_name, sa.animal_type, s.name AS shelter_name,
           (SELECT at.id::text FROM attachments at WHERE at.entity_type = 'shelter_animal' AND at.entity_id = sa.id::text ORDER BY at.sort_order LIMIT 1) AS photo
      FROM adoption_applications a
      JOIN shelter_animals sa ON sa.id = a.animal_id
      JOIN shelters s ON s.id = a.shelter_id
     WHERE a.applicant_id = ${user.id}
     ORDER BY a.updated_at DESC`;
  return { rows };
}

/** Data for /(site)/account/feedback. */
export async function feedback(user: SessionUser) {
  const rows = await sql<{ id: number; reference_code: string; target_type: string; target_label: string | null; issue_type: string; message: string; status: string; admin_response: string | null; created_at: Date; handled_at: Date | null }[]>`
    SELECT id, reference_code, target_type, target_label, issue_type, message, status, admin_response, created_at, handled_at
      FROM feedback_reports WHERE user_id = ${user.id} ORDER BY created_at DESC`;
  return { rows };
}

/** Data for /(site)/account/lost-found. */
export async function lostFound(user: SessionUser) {
  const rows = await sql<{ id: number; reference_code: string; kind: string; pet_name: string | null; animal_type: string; color: string; status: string; event_date: string; responses: number; photo: string | null }[]>`
    SELECT l.id, l.reference_code, l.kind, l.pet_name, l.animal_type, l.color, l.status, l.event_date::text,
           (SELECT count(*)::int FROM lost_found_contacts c WHERE c.to_report_id = l.id) AS responses,
           (SELECT a.id::text FROM attachments a WHERE a.entity_type = 'lost_found' AND a.entity_id = l.id::text ORDER BY a.sort_order LIMIT 1) AS photo
      FROM lost_found_reports l WHERE l.reporter_id = ${user.id} ORDER BY l.created_at DESC`;
  return { rows };
}

/** Data for /(site)/account/profile. */
export async function profile(user: SessionUser) {
  const [details] = await sql<{ notify_email: boolean; created_at: Date; last_login_at: Date | null }[]>`
    SELECT notify_email, created_at, last_login_at FROM users WHERE id = ${user.id}`;
  const sessions = await sql<{ id: string; created_at: Date; last_seen_at: Date; user_agent: string | null; ip: string | null }[]>`
    SELECT id, created_at, last_seen_at, user_agent, host(ip) AS ip FROM sessions
     WHERE user_id = ${user.id} AND expires_at > now() ORDER BY last_seen_at DESC`;
  return { details, sessions };
}

/** Data for /(site)/account/reports. */
export async function reports(user: SessionUser, filter: string) {
  const rows = await sql<{
    id: number; reference_code: string; animal_type: string; situation: string; urgency: string; status: string;
    created_at: Date; updated_at: Date; place: string | null; rescuer: string | null;
  }[]>`
    SELECT r.id, r.reference_code, r.animal_type, r.situation, r.urgency, r.status, r.created_at, r.updated_at,
           concat_ws(', ', b.name, c.name) AS place, split_part(u.full_name, ' ', 1) AS rescuer
      FROM rescue_reports r
      LEFT JOIN barangays b ON b.code = r.barangay_code
      LEFT JOIN cities c ON c.code = r.city_code
      LEFT JOIN users u ON u.id = r.assigned_rescuer_id
     WHERE r.reporter_id = ${user.id}
       AND (${filter} = ''
            OR (${filter} = 'open' AND r.status IN ('pending', 'approved', 'assigned', 'accepted', 'in_progress'))
            OR (${filter} = 'closed' AND r.status IN ('resolved', 'unable_to_locate', 'rejected', 'cancelled')))
     ORDER BY r.updated_at DESC`;
  return { rows };
}

/** Data for /(site)/account/reports/[id]. */
export async function report(user: SessionUser, id: number) {
  const r = await getRescueDetail(Number(id));
  // Reporters only see their own reports (admins use the admin view).
  if (!r || r.reporter_id !== user.id) throw notFound();
  const [timeline, photos] = await Promise.all([getRescueTimeline(r.id, false), getReportPhotos(r.id)]);
  return { r, timeline, photos };
}
