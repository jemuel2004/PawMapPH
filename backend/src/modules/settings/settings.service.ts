import fs from "node:fs";
import { fail, parseInput, refuse, unexpected, type ActionResult } from "@pawmap/shared/action";
import { deleteFiles } from "@/lib/attachments";
import { audit } from "@/lib/audit";
import { requirePermission, requireRole } from "@/lib/auth";
import { codeProblem } from "@/lib/auth/challenge";
import { BACKUP_DIR, queueBackup, workerStatus } from "@/lib/backup";
import { canDeliverTo, forgetMailPassword, MAIL_PASSWORD_KEY, MailError, mailSetup, sendMail, testMailServer } from "@/lib/email/mailer";
import { testEmail } from "@/lib/email/templates";
import { sql, takeTurns, type Tx } from "@/config/database";
import { enqueueJob, oneAtATime } from "@/lib/jobs/queue";
import { clearTileCache } from "@/lib/map-tiles";
import type { MailProviderId, PublicSettings } from "@pawmap/shared/settings";
import type { z } from "zod";
import { forgetSettings, getSettings, saveSettings, type Settings } from "@/lib/settings";
import { getParam } from "@pawmap/shared/list-params";
import { slugify } from "@pawmap/shared/text";
import { notFound } from "@/utils/http-error";
import type { SessionUser } from "@/lib/auth";
import { contains } from "@/lib/search";
import { dropImage, replaceSquareImage } from "../files/files.service";
import { backupSchema, categorySchema, mailSchema, securitySchema, settingsSections, systemSettingsSchema } from "./settings.validation";

const LABELS: Partial<Record<keyof Settings, string>> = {
  "site.name": "site name",
  "site.contact_email": "contact email",
  "site.hotline": "hotline",
  "registration.open": "public registration",
  "rescue.auto_approve": "automatic approval of rescue reports",
  "lostfound.require_review": "lost and found review",
  "privacy.sensitive_grid_km": "sensitive species grid",
  "privacy.public_location_precision_m": "public location precision",
  "duplicates.observation_radius_m": "record duplicate distance",
  "duplicates.observation_days": "record duplicate days",
  "duplicates.rescue_radius_m": "rescue duplicate distance",
  "duplicates.rescue_hours": "rescue duplicate hours",
  "imports.max_file_mb": "import file limit",
  "backups.daily": "daily backups",
  "backups.keep": "backups kept",
  "security.login_max_attempts": "sign-in tries before a pause",
  "security.login_cooldown_minutes": "length of the sign-in pause",
  "security.two_factor": "who needs sign-in codes",
  "security.login_alerts": "sign-in alerts",
  "mail.provider": "mail service",
  "mail.host": "mail server",
  "mail.port": "mail server port",
  "mail.security": "mail encryption",
  "mail.user": "mail user name",
  "mail.from": "sender address",
};

type Section<K extends keyof typeof settingsSections> = z.infer<(typeof settingsSections)[K]>;

const organization = (d: Section<"organization">): Partial<Settings> => ({ "site.name": d.siteName, "site.contact_email": d.contactEmail, "site.hotline": d.hotline ?? "" });
const moderation = (d: Section<"moderation">): Partial<Settings> => ({
  "registration.open": d.registrationOpen,
  "rescue.auto_approve": d.rescueAutoApprove,
  "lostfound.require_review": d.lostFoundReview,
});
const privacy = (d: Section<"privacy">): Partial<Settings> => ({ "privacy.sensitive_grid_km": d.sensitiveGridKm, "privacy.public_location_precision_m": d.publicPrecisionM });
const quality = (d: Section<"quality">): Partial<Settings> => ({
  "duplicates.observation_radius_m": d.obsRadius,
  "duplicates.observation_days": d.obsDays,
  "duplicates.rescue_radius_m": d.rescueRadius,
  "duplicates.rescue_hours": d.rescueHours,
  "imports.max_file_mb": d.importMaxMb,
});

/**
 * Saves one part of the system settings, named in "section" (each has its own page), or all of
 * them when no section is named. A section's unticked checkboxes are saved as off.
 */
export async function saveSystemSettings(input: Record<string, unknown>): Promise<ActionResult> {
  const user = await requirePermission("settings.manage");
  const save = <T,>(schema: z.ZodType<T>, values: (d: T) => Partial<Settings>) => {
    const parsed = parseInput(schema, input);
    return parsed.success ? applySettings(user, values(parsed.data)) : parsed.result;
  };
  switch (input.section) {
    case undefined:
      return save(systemSettingsSchema, (d) => ({ ...organization(d), ...moderation(d), ...privacy(d), ...quality(d) }));
    case "organization":
      return save(settingsSections.organization, organization);
    case "moderation":
      return save(settingsSections.moderation, moderation);
    case "privacy":
      return save(settingsSections.privacy, privacy);
    case "quality":
      return save(settingsSections.quality, quality);
    default:
      return fail("These settings can't be saved here.");
  }
}

export async function saveBackupSettings(input: Record<string, unknown>): Promise<ActionResult> {
  const user = await requirePermission("backups.manage");
  const parsed = parseInput(backupSchema, input);
  if (!parsed.success) return parsed.result;
  return applySettings(user, { "backups.daily": parsed.data.daily, "backups.keep": parsed.data.keep });
}

/**
 * Sign-in protection. Codes can only be made compulsory by someone who has shown that
 * codes reach them, so an administrator can't lock themselves out.
 */
export async function saveSecuritySettings(input: Record<string, unknown>): Promise<ActionResult> {
  const admin = await requireRole("admin");
  const parsed = parseInput(securitySchema, input);
  if (!parsed.success) return parsed.result;
  const d = parsed.data;
  if (d.twoFactor !== "optional") {
    const problem = await codeProblem(admin.email);
    if (problem) return fail(problem, { twoFactor: "Not possible yet" });
    const [me] = await sql<{ verified: boolean }[]>`SELECT email_verified_at IS NOT NULL AS verified FROM users WHERE id = ${admin.id}`;
    if (!me?.verified) {
      return fail("Turn on sign-in codes for your own account first (on your profile). That proves codes reach you, so this can't lock you out.", { twoFactor: "Confirm your own email first" });
    }
  }
  return applySettings(admin, {
    "security.login_max_attempts": d.maxAttempts,
    "security.login_cooldown_minutes": d.cooldownMinutes,
    "security.two_factor": d.twoFactor,
    "security.login_alerts": d.loginAlerts,
  });
}

/** Sends the signed-in administrator a test message, to check the mail server's settings. */
export async function sendTestEmail(): Promise<ActionResult> {
  const admin = await requireRole("admin");
  const problem = await codeProblem(admin.email);
  if (problem) return fail(problem);
  const { mode } = await mailSetup();
  try {
    await sendMail(admin.email, testEmail({ site: (await getSettings())["site.name"], name: admin.fullName }), { kind: "test" });
  } catch (err) {
    return fail(err instanceof MailError ? err.message : "The message couldn't be sent.");
  }
  await audit({ actor: admin, action: "settings.test_email", entityType: "settings", summary: "Sent a test email" });
  return { ok: true, message: mode === "smtp" ? `Sent to ${admin.email}. Check your inbox, and the spam folder.` : "Saved as a file in backend/storage/outbox. No mail server is set up yet." };
}

/** Email sent and waiting over the last 7 days, and the latest delivery problem. */
async function mailActivity() {
  const [row] = await sql<{ sent: number; waiting: number; failed: number; last_error: string | null }[]>`
    SELECT count(*) FILTER (WHERE status = 'sent')::int AS sent, count(*) FILTER (WHERE status IN ('queued', 'sending'))::int AS waiting,
           count(*) FILTER (WHERE status = 'failed')::int AS failed,
           (SELECT last_error FROM email_outbox WHERE last_error IS NOT NULL AND created_at > now() - interval '7 days' ORDER BY created_at DESC LIMIT 1) AS last_error
      FROM email_outbox WHERE created_at > now() - interval '7 days'`;
  return row;
}

const MAIL_KEYS = ["mail.provider", "mail.host", "mail.port", "mail.security", "mail.user", "mail.from"] as const;

async function storedMailPassword() {
  const [row] = await sql<{ value: unknown }[]>`SELECT value FROM system_settings WHERE key = ${MAIL_PASSWORD_KEY}`;
  return typeof row?.value === "string" ? row.value : "";
}

/** Data for /admin/settings/email. The saved password itself never leaves the API. */
export async function adminMail() {
  const admin = await requireRole("admin");
  const [setup, settings, password, activity] = await Promise.all([mailSetup(), getSettings(), storedMailPassword(), mailActivity()]);
  const environment = setup.source === "environment" && setup.server ? { server: `${setup.server.host}:${setup.server.port}`, user: setup.server.user, from: setup.server.from } : null;
  return {
    mode: setup.mode,
    source: setup.source,
    environment,
    saved: {
      provider: settings["mail.provider"],
      host: settings["mail.host"],
      port: settings["mail.port"],
      security: settings["mail.security"],
      user: settings["mail.user"],
      from: settings["mail.from"],
      hasPassword: password !== "",
    },
    me: { email: admin.email, canReceive: canDeliverTo(admin.email, setup.mode) },
    activity,
  };
}

/**
 * Saves the mail server from the Email settings page, after checking that it answers and accepts
 * the user name and password, so a typing mistake never replaces a server that works.
 */
export async function saveMailSettings(input: Record<string, unknown>): Promise<ActionResult> {
  const admin = await requireRole("admin");
  if ((await mailSetup()).source === "environment") return fail("This server's email comes from its environment (SMTP_HOST). Change it there.");
  const parsed = parseInput(mailSchema, input);
  if (!parsed.success) return parsed.result;
  const d = parsed.data;
  const saved = await storedMailPassword();
  const pass = d.password ?? saved;
  if (d.user && !pass) return fail("Enter the password for this account.", { password: "Required" });

  const problem = await testMailServer({ host: d.host, port: d.port, secure: d.security === "tls", user: d.user ?? "", pass, from: d.from });
  if (problem) return fail(`Not saved. ${problem}`);

  const current = await getSettings();
  const next: Partial<Settings> = {
    "mail.provider": d.provider as MailProviderId,
    "mail.host": d.host,
    "mail.port": d.port,
    "mail.security": d.security,
    "mail.user": d.user ?? "",
    "mail.from": d.from,
  };
  const changed = MAIL_KEYS.filter((k) => JSON.stringify(current[k]) !== JSON.stringify(next[k]));
  const newPassword = d.password !== null && d.password !== saved;
  if (!changed.length && !newPassword) return { ok: true, message: "No changes to save. The server answered." };
  try {
    await sql.begin(async (tx) => {
      if (changed.length) await saveSettings(Object.fromEntries(changed.map((k) => [k, next[k]])) as Partial<Settings>, admin.id, tx);
      if (newPassword) {
        await tx`
          INSERT INTO system_settings (key, value, updated_by, updated_at) VALUES (${MAIL_PASSWORD_KEY}, ${tx.json(d.password)}, ${admin.id}, now())
          ON CONFLICT (key) DO UPDATE SET value = EXCLUDED.value, updated_by = EXCLUDED.updated_by, updated_at = now()`;
      }
    });
  } catch (err) {
    return unexpected(err, "saveMailSettings");
  }
  forgetSettings();
  forgetMailPassword();
  await audit({
    actor: admin,
    action: "settings.updated",
    entityType: "settings",
    summary: `Changed the ${[...changed.map((k) => LABELS[k] ?? k), ...(newPassword ? ["mail password"] : [])].join(", ")}`,
    // The password is recorded as changed, never written down.
    details: { ...Object.fromEntries(changed.map((k) => [k, { from: current[k], to: next[k] }])), ...(newPassword && { "mail.password": "changed" }) },
  });
  return { ok: true, message: "Saved. The mail server answered and accepted the sign-in." };
}

/** Stops using the saved mail server. Refused while everyone or the team must enter emailed codes. */
export async function removeMailSettings(): Promise<ActionResult> {
  const admin = await requireRole("admin");
  if ((await mailSetup()).source === "environment") return fail("This server's email comes from its environment (SMTP_HOST). Change it there.");
  if ((await getSettings())["security.two_factor"] !== "optional") {
    return fail("Sign-in codes are required for some people (Security settings). Make them optional first, or those people couldn't sign in.");
  }
  await sql`DELETE FROM system_settings WHERE key = ANY(${[...MAIL_KEYS, MAIL_PASSWORD_KEY]})`;
  forgetSettings();
  forgetMailPassword();
  await audit({ actor: admin, action: "settings.updated", entityType: "settings", summary: "Removed the mail server" });
  return { ok: true, message: "Mail server removed." };
}

/** Data for /admin/settings/security. */
export async function adminSecurity() {
  const admin = await requireRole("admin");
  const [settings, [me], [people], outbox, setup] = await Promise.all([
    getSettings(),
    sql<{ verified: boolean }[]>`SELECT email_verified_at IS NOT NULL AS verified FROM users WHERE id = ${admin.id}`,
    sql<{ active: number; codes: number; undeliverable: number }[]>`
      SELECT count(*)::int AS active, count(*) FILTER (WHERE two_factor)::int AS codes,
             count(*) FILTER (WHERE email::text ~* '(\.|@)(test|invalid|example)$')::int AS undeliverable
        FROM users WHERE status = 'active'`,
    mailActivity(),
    mailSetup(),
  ]);
  return {
    settings,
    confirmed: me?.verified ?? false,
    people,
    mail: {
      mode: setup.mode,
      source: setup.source,
      server: setup.server ? `${setup.server.host}:${setup.server.port}` : null,
      myAddressWorks: canDeliverTo(admin.email, setup.mode),
      ...outbox,
    },
  };
}

async function applySettings(user: SessionUser, next: Partial<Settings>): Promise<ActionResult> {
  try {
    const current = await getSettings();
    const changed = (Object.keys(next) as (keyof Settings)[]).filter((k) => JSON.stringify(current[k]) !== JSON.stringify(next[k]));
    if (!changed.length) return { ok: true, message: "No changes to save." };
    await saveSettings(Object.fromEntries(changed.map((k) => [k, next[k]])) as Partial<Settings>, user.id);
    if (changed.includes("privacy.sensitive_grid_km")) clearTileCache();
    await audit({
      actor: user,
      action: "settings.updated",
      entityType: "settings",
      summary: `Changed ${changed.map((k) => LABELS[k] ?? k).join(", ")}`,
      details: Object.fromEntries(changed.map((k) => [k, { from: current[k], to: next[k] }])),
    });
    return { ok: true, message: `Saved ${changed.length} ${changed.length === 1 ? "change" : "changes"}.` };
  } catch (err) {
    return unexpected(err, "applySettings");
  }
}

// --- Animal categories ------------------------------------------------------

export async function saveCategory(input: Record<string, unknown>): Promise<ActionResult> {
  const user = await requirePermission("settings.manage");
  const parsed = parseInput(categorySchema, input);
  if (!parsed.success) return parsed.result;
  const d = parsed.data;
  const groups = [...new Set((d.taxonGroups ?? "").split(/[,\n]/).map((s) => s.trim()).filter(Boolean))];
  if (groups.some((g) => !/^[A-Za-z]+$/.test(g))) return fail("Taxon groups are single words such as Aves or Mammalia.", { taxonGroups: "Use class names separated by commas" });
  try {
    const { id, assigned } = await sql.begin(async (tx) => {
      await takeTurns(tx, "animal-categories");
      const [clash] = await tx`SELECT 1 FROM animal_categories WHERE lower(name) = lower(${d.name}) AND id IS DISTINCT FROM ${d.id ?? null}`;
      if (clash) throw refuse("Another category already has this name.", { name: "Already used" });
      let id = d.id;
      if (id) {
        const updated = await tx`
          UPDATE animal_categories SET name = ${d.name}, description = ${d.description ?? null}, kind = ${d.kind},
                 taxon_groups = ${groups}, sort_order = ${d.sortOrder}, is_active = ${d.isActive}
           WHERE id = ${id}`;
        if (!updated.count) throw refuse("This category was deleted.");
      } else {
        let slug = slugify(d.name) || "category";
        const [taken] = await tx`SELECT 1 FROM animal_categories WHERE slug = ${slug}`;
        if (taken) slug = `${slug}-${Date.now().toString(36).slice(-4)}`;
        const [row] = await tx<{ id: number }[]>`
          INSERT INTO animal_categories (slug, name, description, kind, taxon_groups, sort_order, is_active)
          VALUES (${slug}, ${d.name}, ${d.description ?? null}, ${d.kind}, ${groups}, ${d.sortOrder}, ${d.isActive})
          RETURNING id`;
        id = row.id;
      }
      // Species in the listed classes that have no category yet join this one.
      const assigned = groups.length ? (await tx`UPDATE species SET category_id = ${id} WHERE category_id IS NULL AND class_name = ANY(${groups})`).count : 0;
      if (assigned) await tx`UPDATE observations o SET category_id = s.category_id FROM species s WHERE s.id = o.species_id AND o.category_id IS NULL AND s.category_id = ${id}`;
      return { id, assigned };
    });
    if (assigned) clearTileCache();
    await audit({ actor: user, action: d.id ? "category.updated" : "category.created", entityType: "animal_category", entityId: id, summary: `${d.id ? "Updated" : "Created"} animal category "${d.name}"${assigned ? ` and assigned ${assigned} species` : ""}` });
    return { ok: true, message: assigned ? `Saved. ${assigned} uncategorized species were added to it.` : "Category saved." };
  } catch (err) {
    return unexpected(err, "saveCategory");
  }
}

export async function deleteCategory(id: number): Promise<ActionResult> {
  const user = await requirePermission("settings.manage");
  const name = await sql.begin(async (tx) => {
    const [c] = await tx<{ name: string; species: number; records: number }[]>`
      SELECT c.name, (SELECT count(*)::int FROM species s WHERE s.category_id = c.id) AS species,
             (SELECT count(*)::int FROM observations o WHERE o.category_id = c.id) AS records
        FROM animal_categories c WHERE c.id = ${id} FOR UPDATE`;
    if (!c) throw refuse("Category not found.");
    if (c.species || c.records) throw refuse(`"${c.name}" is used by ${c.species.toLocaleString()} species and ${c.records.toLocaleString()} records. Turn it off instead, or move them first.`);
    await tx`DELETE FROM animal_categories WHERE id = ${id}`;
    return c.name;
  });
  await audit({ actor: user, action: "category.deleted", entityType: "animal_category", entityId: id, summary: `Deleted animal category "${name}"` });
  return { ok: true, message: `"${name}" deleted.` };
}

// --- Geography ----------------------------------------------------------------

export async function reassignAreas(): Promise<ActionResult> {
  const user = await requirePermission("settings.manage");
  const id = await oneAtATime("refresh_stats", (tx) => enqueueJob("refresh_stats", {}, user.id, tx));
  if (!id) return fail("Area assignment is already queued or running.");
  await audit({ actor: user, action: "job.started", entityType: "job", entityId: "refresh_stats", summary: "Started area assignment and statistics refresh" });
  const worker = await workerStatus();
  return worker.online
    ? { ok: true, message: "Queued. Unplaced records will be matched to their barangay." }
    : { ok: true, message: "Queued, but the worker isn't running. Start it with npm run worker." };
}

// --- Backups ------------------------------------------------------------------

export async function createBackup(): Promise<ActionResult> {
  const user = await requirePermission("backups.create");
  const id = await oneAtATime("backup", (tx) => queueBackup(user.id, "manual", tx));
  if (!id) return fail("A backup is already queued or running.");
  await audit({ actor: user, action: "backup.started", entityType: "backup", entityId: id, summary: `Started backup #${id}` });
  const worker = await workerStatus();
  return worker.online
    ? { ok: true, message: "Backup started. It usually takes under a minute." }
    : { ok: true, message: "Backup queued, but the worker isn't running. Start it with npm run worker." };
}

export async function verifyBackupNow(id: number): Promise<ActionResult> {
  const user = await requirePermission("backups.create");
  const [b] = await sql<{ status: string }[]>`SELECT status FROM backups WHERE id = ${id}`;
  if (!b) return fail("Backup not found.");
  if (b.status !== "completed") return fail("Only completed backups can be tested.");
  const job = await oneAtATime("backup", (tx) => enqueueJob("backup", { backupId: id, verify: true }, user.id, tx));
  if (!job) return fail("Another backup task is running. Try again when it finishes.");
  await audit({ actor: user, action: "backup.verify_started", entityType: "backup", entityId: id, summary: `Started a test restore of backup #${id}` });
  return { ok: true, message: "Test restore started. The result appears here when it finishes." };
}

export async function deleteBackup(id: number): Promise<ActionResult> {
  const user = await requirePermission("backups.delete");
  const b = await sql.begin(async (tx) => {
    // Two deletions at once can't each leave the other as "the last one".
    await takeTurns(tx, "backups");
    const [b] = await tx<{ file_name: string; file_path: string; status: string }[]>`SELECT file_name, file_path, status FROM backups WHERE id = ${id}`;
    if (!b) throw refuse("This backup was already deleted.");
    if (b.status === "queued" || b.status === "running") throw refuse("This backup is still being made. Wait for it to finish.");
    const [{ n }] = await tx<{ n: number }[]>`SELECT count(*)::int AS n FROM backups WHERE status = 'completed' AND id <> ${id}`;
    if (b.status === "completed" && n === 0) throw refuse("This is the only completed backup. Make a new one before deleting it.");
    await tx`DELETE FROM backups WHERE id = ${id}`;
    return b;
  });
  if (b.file_path.startsWith(BACKUP_DIR)) fs.rmSync(b.file_path, { force: true });
  await audit({ actor: user, action: "backup.deleted", entityType: "backup", entityId: id, summary: `Deleted backup ${b.file_name}` });
  return { ok: true, message: "Backup deleted." };
}

/**
 * A completed backup's file, for download. A backup holds every account and report, so only
 * administrators can take one away, and every download is written to the audit log.
 */
export async function backupDownload(id: number) {
  const admin = await requireRole("admin");
  const [b] = await sql<{ file_name: string; file_path: string; status: string }[]>`SELECT file_name, file_path, status FROM backups WHERE id = ${id}`;
  if (!b || b.status !== "completed" || !b.file_path.startsWith(BACKUP_DIR) || !fs.existsSync(b.file_path)) throw notFound("Backup not found");
  await audit({ actor: admin, action: "backup.downloaded", entityType: "backup", entityId: id, summary: `Downloaded backup ${b.file_name}` });
  return { path: b.file_path, name: b.file_name, size: fs.statSync(b.file_path).size };
}

/** Settings anyone may see (site logo, footer contact details, whether sign-ups are open). */
export async function publicSettings(): Promise<PublicSettings> {
  const s = await getSettings();
  return {
    siteName: s["site.name"],
    contactEmail: s["site.contact_email"],
    hotline: s["site.hotline"],
    registrationOpen: s["registration.open"],
    logoUrl: s["site.logo"] ? `/api/files/${s["site.logo"]}` : null,
  };
}

/** Sets the site logo, or with "" the built-in one, and returns the uploaded logo there was. */
async function swapLogo(tx: Tx, userId: string, id: string) {
  await takeTurns(tx, "site-logo");
  const [before] = await tx<{ id: string | null }[]>`SELECT value #>> '{}' AS id FROM system_settings WHERE key = 'site.logo'`;
  await saveSettings({ "site.logo": id }, userId, tx);
  return before?.id || null;
}

/** Replaces the site logo with an image cropped to a circle in the browser. */
export async function setLogo(user: SessionUser, fileName: string, data: Buffer): Promise<ActionResult<{ url: string }>> {
  const saved = await replaceSquareImage(user, "site_logo", "site", fileName, data, (tx, id) => swapLogo(tx, user.id, id));
  forgetSettings();
  await audit({ actor: user, action: "settings.logo_updated", entityType: "settings", summary: "Changed the site logo" });
  return { ok: true, message: "Logo updated. It now appears across the site.", data: { url: saved.url } };
}

/** Goes back to the built-in PawMap logo. */
export async function removeLogo(): Promise<ActionResult> {
  const user = await requirePermission("settings.manage");
  const unused = await sql.begin(async (tx) => dropImage(tx, await swapLogo(tx, user.id, "")));
  if (!unused.length) return { ok: true, message: "The built-in logo is already in use." };
  forgetSettings();
  await deleteFiles(unused);
  await audit({ actor: user, action: "settings.logo_removed", entityType: "settings", summary: "Restored the built-in logo" });
  return { ok: true, message: "The built-in PawMap logo is back." };
}

/** Data for /admin/settings. */
export async function adminGeneral() {
  const [settings, [last]] = await Promise.all([
    getSettings(),
    sql<{ updated_at: Date; full_name: string | null }[]>`
      SELECT s.updated_at, u.full_name FROM system_settings s LEFT JOIN users u ON u.id = s.updated_by
       WHERE s.key NOT LIKE 'worker.%' ORDER BY s.updated_at DESC LIMIT 1`,
  ]);
  return { settings, last };
}

/** Data for /admin/settings/categories. */
export async function adminCategories() {
  type CategoryValues = { id: number; name: string; description: string | null; kind: string; taxon_groups: string[]; sort_order: number; is_active: boolean };
  const [categories, unassigned] = await Promise.all([
    sql<(CategoryValues & { slug: string; species: number; records: number })[]>`
      SELECT c.id, c.slug, c.name, c.description, c.kind, c.taxon_groups, c.sort_order, c.is_active,
             (SELECT count(*)::int FROM species s WHERE s.category_id = c.id) AS species,
             (SELECT count(*)::int FROM observations o WHERE o.category_id = c.id AND o.status = 'active') AS records
        FROM animal_categories c ORDER BY c.sort_order, c.name`,
    sql<{ class_name: string | null; species: number }[]>`
      SELECT class_name, count(*)::int AS species FROM species WHERE category_id IS NULL GROUP BY 1 ORDER BY 2 DESC LIMIT 12`,
  ]);
  return { categories, unassigned };
}

/** Data for /admin/settings/backups. */
export async function adminBackups() {
  type VerifyResult = { ok: boolean; seconds?: number; error?: string; tables?: { table: string; live: number; restored: number; match: boolean }[] };
  const [backups, worker, settings, activeJobs] = await Promise.all([
    sql<{ id: number; kind: string; stale: boolean; file_name: string; file_path: string; byte_size: number | null; status: string; error_message: string | null; verified_at: Date | null; verify_result: VerifyResult | null; created_at: Date; finished_at: Date | null; author: string | null }[]>`
      SELECT b.*, b.created_at < now() - interval '26 hours' AS stale, u.full_name AS author FROM backups b LEFT JOIN users u ON u.id = b.created_by ORDER BY b.created_at DESC LIMIT 50`,
    workerStatus(),
    getSettings(),
    sql<{ id: number; message: string | null; payload: { verify?: boolean } }[]>`
      SELECT id, message, payload FROM jobs WHERE type = 'backup' AND status IN ('queued', 'running') ORDER BY id`,
  ]);
  return {
    // Whether the file is still on the API server's disk decides if Download and Test restore are offered.
    backups: backups.map(({ file_path, ...b }) => ({ ...b, exists: b.status === "completed" && fs.existsSync(file_path) })),
    worker,
    daily: settings["backups.daily"],
    keep: settings["backups.keep"],
    activeJobs,
    backupDir: BACKUP_DIR,
  };
}

// --- Geographic area browser ---------------------------------------------------

type Level = "region" | "province" | "city" | "barangay";
const TABLE: Record<Level, string> = { region: "regions", province: "provinces", city: "cities", barangay: "barangays" };
const CODE_COL: Record<Level, string> = { region: "region_code", province: "province_code", city: "city_code", barangay: "barangay_code" };
const CHILD: Record<Level, Level | null> = { region: "province", province: "city", city: "barangay", barangay: null };

type Row = { code: string; name: string; kind: string | null; has_boundary: boolean; area_km2: string | null; children: number; records: number; reports: number };

async function children(level: Level, parentLevel: Level | null, parentCode: string | null) {
  const child = CHILD[level];
  const parentFilter = parentLevel && parentCode ? sql`WHERE a.${sql(CODE_COL[parentLevel])} = ${parentCode}` : sql``;
  const countFilter = parentLevel && parentCode ? sql`AND ${sql(CODE_COL[parentLevel])} = ${parentCode}` : sql``;
  const childCount = child
    ? sql`(SELECT count(*)::int FROM ${sql(TABLE[child])} c WHERE c.${sql(CODE_COL[level])} = a.code)`
    : sql`0`;
  return sql<Row[]>`
    WITH rec AS (SELECT ${sql(CODE_COL[level])} AS code, count(*)::int AS n FROM observations WHERE status = 'active' ${countFilter} GROUP BY 1),
         rep AS (SELECT ${sql(CODE_COL[level])} AS code, count(*)::int AS n FROM rescue_reports WHERE true ${countFilter} GROUP BY 1)
    SELECT a.code, a.name, ${level === "province" || level === "city" ? sql`a.kind` : sql`NULL`} AS kind, a.geom IS NOT NULL AS has_boundary,
           ${level === "barangay" ? sql`NULL` : sql`a.area_km2::text`} AS area_km2, ${childCount} AS children,
           coalesce(rec.n, 0) AS records, coalesce(rep.n, 0) AS reports
      FROM ${sql(TABLE[level])} a
      LEFT JOIN rec ON rec.code = a.code
      LEFT JOIN rep ON rep.code = a.code
      ${parentFilter}
     ORDER BY a.name`;
}

/** Data for /admin/settings/geography: totals, the drill-down path and either one level of areas or search matches. */
export async function geography(sp: Record<string, string | undefined>) {
  const q = getParam(sp, "q");
  const regionCode = getParam(sp, "region");
  const provinceCode = getParam(sp, "province");
  const cityCode = getParam(sp, "city");

  const [[totals], [path]] = await Promise.all([
    sql<{ regions: number; provinces: number; cities: number; barangays: number; barangays_mapped: number; unplaced: number; unplaced_reports: number }[]>`
      SELECT (SELECT count(*)::int FROM regions) AS regions, (SELECT count(*)::int FROM provinces) AS provinces,
             (SELECT count(*)::int FROM cities) AS cities, (SELECT count(*)::int FROM barangays) AS barangays,
             (SELECT count(*)::int FROM barangays WHERE geom IS NOT NULL) AS barangays_mapped,
             (SELECT count(*)::int FROM observations WHERE status = 'active' AND region_code IS NULL) AS unplaced,
             (SELECT count(*)::int FROM rescue_reports WHERE region_code IS NULL) AS unplaced_reports`,
    sql<{ region: string | null; region_name: string | null; province: string | null; province_name: string | null; city: string | null; city_name: string | null }[]>`
      SELECT r.code AS region, r.name AS region_name, p.code AS province, p.name AS province_name, c.code AS city, c.name AS city_name
        FROM (SELECT 1) x
        LEFT JOIN cities c ON c.code = ${cityCode}
        LEFT JOIN provinces p ON p.code = coalesce(c.province_code, ${provinceCode})
        LEFT JOIN regions r ON r.code = coalesce(p.region_code, ${regionCode})`,
  ]);

  const level: Level = path.city ? "barangay" : path.province ? "city" : path.region ? "province" : "region";
  const parent: [Level | null, string | null] =
    level === "barangay" ? ["city", path.city] : level === "city" ? ["province", path.province] : level === "province" ? ["region", path.region] : [null, null];

  const [rows, matches] = await Promise.all([
    q ? Promise.resolve([] as Row[]) : children(level, parent[0], parent[1]),
    q
      ? sql<{ level: Level; code: string; name: string; context: string }[]>`
          (SELECT 'region' AS level, code, name, '' AS context FROM regions WHERE ${contains(q, "name")} LIMIT 10)
          UNION ALL
          (SELECT 'province', p.code, p.name, r.name FROM provinces p JOIN regions r ON r.code = p.region_code WHERE ${contains(q, "p.name")} LIMIT 20)
          UNION ALL
          (SELECT 'city', c.code, c.name, p.name FROM cities c JOIN provinces p ON p.code = c.province_code WHERE ${contains(q, "c.name")} LIMIT 30)
          UNION ALL
          (SELECT 'barangay', b.code, b.name, c.name || ', ' || p.name FROM barangays b JOIN cities c ON c.code = b.city_code JOIN provinces p ON p.code = c.province_code
            WHERE ${contains(q, "b.name")} ORDER BY b.name LIMIT 40)`
      : Promise.resolve([]),
  ]);
  return { totals, path, level, rows, matches };
}
