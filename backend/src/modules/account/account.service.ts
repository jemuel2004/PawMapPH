import { z } from "zod";
import { fail, parseInput, unexpected, type ActionResult } from "@pawmap/shared/action";
import type { CodeChallenge } from "@pawmap/shared/types";
import { deleteFiles } from "@/lib/attachments";
import { audit } from "@/lib/audit";
import { requireUser, type SessionUser } from "@/lib/auth";
import { checkCode, codeProblem, currentChallenge, openChallenge, resendCode } from "@/lib/auth/challenge";
import { confirmPassword } from "@/lib/auth/confirm-password";
import { hashPassword } from "@/lib/auth/password";
import { currentSessionId, revokeUserSessions } from "@/lib/auth/session";
import { mailSetup } from "@/lib/email/mailer";
import { queueEmailChanged } from "@/lib/email/outbox";
import { sql, type Tx } from "@/config/database";
import { email, optionalPhone, password, requiredText } from "@pawmap/shared/validation";
import { getReportPhotos, getRescueDetail, getRescueTimeline } from "@/database/queries/rescues";
import { notFound } from "@/utils/http-error";
import { needsCode } from "../auth/auth.service";
import { dropImage, replaceSquareImage } from "../files/files.service";

/**
 * Gives the account another profile photo, or none, and returns the one it had. Two uploads at once take
 * turns here. FOR NO KEY UPDATE, because the new photo's record already holds a key-share lock on this
 * row (it names the uploader): with FOR UPDATE, two uploads would each wait for the other (a deadlock).
 */
async function swapAvatar(tx: Tx, userId: string, id: string | null) {
  const [before] = await tx<{ avatar_id: string | null }[]>`SELECT avatar_id::text FROM users WHERE id = ${userId} FOR NO KEY UPDATE`;
  await tx`UPDATE users SET avatar_id = ${id} WHERE id = ${userId}`;
  return before?.avatar_id ?? null;
}

/** Sets the account's profile photo (cropped to a circle in the browser). */
export async function setAvatar(user: SessionUser, fileName: string, data: Buffer): Promise<ActionResult<{ url: string }>> {
  const saved = await replaceSquareImage(user, "user_avatar", user.id, fileName, data, (tx, id) => swapAvatar(tx, user.id, id));
  await audit({ actor: user, action: "account.photo_updated", entityType: "user", entityId: user.id, summary: "Changed profile photo" });
  return { ok: true, message: "Profile photo updated.", data: { url: saved.url } };
}

/** Removes the profile photo; the account's initials show instead. */
export async function removeAvatar(): Promise<ActionResult> {
  const user = await requireUser();
  const unused = await sql.begin(async (tx) => dropImage(tx, await swapAvatar(tx, user.id, null)));
  if (!unused.length) return { ok: true, message: "There is no profile photo to remove." };
  await deleteFiles(unused);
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
  const refused = await confirmPassword(user, parsed.data.current);
  if (refused) return refused;
  await sql`UPDATE users SET password_hash = ${await hashPassword(parsed.data.password)}, must_change_password = false WHERE id = ${user.id}`;
  await revokeUserSessions(user.id, true);
  await audit({ actor: user, action: "account.password_changed", entityType: "user", entityId: user.id, summary: "Changed password and signed out other devices" });
  return { ok: true, message: "Password changed. Other devices were signed out." };
}

const emailTaken = () => fail("Another account already uses that email.", { email: "Already in use" });

/** Writes a new sign-in email, notes it and tells the previous address. */
async function applyEmail(user: SessionUser, next: string, confirmed: boolean): Promise<ActionResult<{ challenge: null }>> {
  let previous: string;
  try {
    const [row] = await sql<{ previous: string }[]>`
      UPDATE users u SET email = ${next}, email_verified_at = ${confirmed ? sql`now()` : null}
        FROM (SELECT id, email::text AS previous FROM users WHERE id = ${user.id} FOR UPDATE) old
       WHERE u.id = old.id RETURNING old.previous`;
    previous = row.previous;
  } catch (err) {
    // Another account took the address between the check and the update.
    if ((err as { code?: string }).code === "23505") return emailTaken();
    return unexpected(err, "changeEmail");
  }
  await audit({ actor: user, action: "account.email_changed", entityType: "user", entityId: user.id, summary: "Changed sign-in email", details: { from: previous, to: next } });
  await queueEmailChanged(user, previous, next).catch((err) => console.error("[account] could not queue the email-change notice:", err));
  return { ok: true, message: `Email changed. Sign in with ${next} from now on.`, data: { challenge: null } };
}

/**
 * Changes the sign-in email of the signed-in administrator, confirmed with the current password.
 * Other accounts ask an administrator, who changes it on the account's page under Users.
 * Where this site can send email, the new address is confirmed with a code before it takes over.
 */
export async function changeEmail(input: Record<string, unknown>): Promise<ActionResult<{ challenge: CodeChallenge | null }>> {
  const user = await requireUser();
  if (user.role !== "admin") return fail("Ask an administrator to change your email.");
  const parsed = parseInput(z.object({ email, current: z.string().min(1, "Enter your current password") }), input);
  if (!parsed.success) return parsed.result;
  const d = parsed.data;
  const refused = await confirmPassword(user, d.current);
  if (refused) return refused;
  if (user.email.toLowerCase() === d.email) return fail("That is already your email.", { email: "This is your current email" });
  const [clash] = await sql`SELECT 1 FROM users WHERE email = ${d.email} AND id <> ${user.id}`;
  if (clash) return emailTaken();

  // An address nobody can open would lock out an account that signs in with codes.
  const [row] = await sql<{ two_factor: boolean }[]>`SELECT two_factor FROM users WHERE id = ${user.id}`;
  if ((await mailSetup()).mode === "smtp" || (await needsCode({ role: user.role, two_factor: row.two_factor }))) {
    const sent = await openChallenge(user, { purpose: "email_change", email: d.email });
    return sent.ok ? { ok: true, message: sent.message, data: { challenge: sent.data ?? null } } : sent;
  }
  return applyEmail(user, d.email, false);
}

/** Finishes an email change with the code sent to the new address. */
export async function confirmEmail(input: Record<string, unknown>): Promise<ActionResult<{ challenge: null }>> {
  const user = await requireUser();
  const checked = await checkCode("email_change", input.code);
  if (!checked.ok) return checked.result;
  if (checked.challenge.userId !== user.id) return fail("This step has expired. Please start again.", undefined, { code: "start_again" });
  return applyEmail(user, checked.challenge.email, true);
}

// --- Sign-in codes -------------------------------------------------------------

/** Sends a code to the account's address; entering it turns sign-in codes on. */
export async function startTwoFactor(): Promise<ActionResult<CodeChallenge>> {
  const user = await requireUser();
  return openChallenge(user, { purpose: "two_factor", email: user.email });
}

/** Turns sign-in codes on, now that the person has shown they can open the address. */
export async function confirmTwoFactor(input: Record<string, unknown>): Promise<ActionResult> {
  const user = await requireUser();
  const checked = await checkCode("two_factor", input.code);
  if (!checked.ok) return checked.result;
  const updated = await sql`
    UPDATE users SET two_factor = true, email_verified_at = now() WHERE id = ${user.id} AND id = ${checked.challenge.userId} AND email = ${checked.challenge.email}`;
  if (!updated.count) return fail("Your email changed since this code was sent. Please start again.", undefined, { code: "start_again" });
  await audit({ actor: user, action: "account.two_factor_on", entityType: "user", entityId: user.id, summary: "Turned on sign-in codes by email" });
  return { ok: true, message: "Sign-in codes are on. We'll email you a code each time you sign in." };
}

/** Turns sign-in codes off, confirmed with the current password. */
export async function turnOffTwoFactor(input: Record<string, unknown>): Promise<ActionResult> {
  const user = await requireUser();
  const refused = await confirmPassword(user, input.current);
  if (refused) return refused;
  await sql`UPDATE users SET two_factor = false WHERE id = ${user.id}`;
  await audit({ actor: user, action: "account.two_factor_off", entityType: "user", entityId: user.id, summary: "Turned off sign-in codes by email" });
  return {
    ok: true,
    message: (await needsCode({ role: user.role, two_factor: false }))
      ? "Turned off, but this site still requires codes for your account."
      : "Sign-in codes are off. Your password alone signs you in.",
  };
}

/** Another code for the step in progress on the profile page. */
export async function resendAccountCode(input: Record<string, unknown>): Promise<ActionResult<{ resendIn: number }>> {
  await requireUser();
  return resendCode(input.purpose === "email_change" ? "email_change" : "two_factor");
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
  const [details] = await sql<{ notify_email: boolean; created_at: Date; last_login_at: Date | null; two_factor: boolean }[]>`
    SELECT notify_email, created_at, last_login_at, two_factor FROM users WHERE id = ${user.id}`;
  const sessions = await sql<{ current: boolean; last_seen_at: Date; user_agent: string | null; ip: string | null }[]>`
    SELECT id = ${(await currentSessionId()) ?? ""} AS current, last_seen_at, user_agent, host(ip) AS ip FROM sessions
     WHERE user_id = ${user.id} AND expires_at > now() ORDER BY current DESC, last_seen_at DESC`;
  return {
    details,
    sessions,
    security: {
      codesOn: details.two_factor,
      codesRequired: await needsCode({ role: user.role, two_factor: false }),
      /** Why codes can't be turned on right now, or null. */
      codesProblem: await codeProblem(user.email),
      emailsWork: (await mailSetup()).mode !== "off",
      /** A code this browser still has to enter, so a reload doesn't lose the step. */
      pending: (await currentChallenge("two_factor")) ?? (await currentChallenge("email_change")),
    },
  };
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
