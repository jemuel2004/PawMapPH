import fs from "node:fs";
import { fail, parseInput, unexpected, type ActionResult } from "@pawmap/shared/action";
import { audit } from "@/lib/audit";
import { requireRole } from "@/lib/auth";
import { BACKUP_DIR, queueBackup, workerStatus } from "@/lib/backup";
import { sql } from "@/config/database";
import { enqueueJob } from "@/lib/jobs/queue";
import { clearTileCache } from "@/lib/map-tiles";
import type { PublicSettings } from "@pawmap/shared/settings";
import { getSettings, saveSettings, type Settings } from "@/lib/settings";
import { getParam, likePattern } from "@pawmap/shared/list-params";
import { slugify } from "@pawmap/shared/text";
import { notFound } from "@/utils/http-error";
import type { SessionUser } from "@/lib/auth";
import { deleteAttachment, saveSquareImage } from "../files/files.service";
import { systemSettingsSchema, backupSchema, categorySchema } from "./settings.validation";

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
};

export async function saveSystemSettings(input: Record<string, unknown>): Promise<ActionResult> {
  const admin = await requireRole("admin");
  const parsed = parseInput(systemSettingsSchema, input);
  if (!parsed.success) return parsed.result;
  const d = parsed.data;
  const next: Partial<Settings> = {
    "site.name": d.siteName,
    "site.contact_email": d.contactEmail,
    "site.hotline": d.hotline ?? "",
    "registration.open": d.registrationOpen,
    "rescue.auto_approve": d.rescueAutoApprove,
    "lostfound.require_review": d.lostFoundReview,
    "privacy.sensitive_grid_km": d.sensitiveGridKm,
    "privacy.public_location_precision_m": d.publicPrecisionM,
    "duplicates.observation_radius_m": d.obsRadius,
    "duplicates.observation_days": d.obsDays,
    "duplicates.rescue_radius_m": d.rescueRadius,
    "duplicates.rescue_hours": d.rescueHours,
    "imports.max_file_mb": d.importMaxMb,
  };
  return applySettings(admin, next);
}

export async function saveBackupSettings(input: Record<string, unknown>): Promise<ActionResult> {
  const admin = await requireRole("admin");
  const parsed = parseInput(backupSchema, input);
  if (!parsed.success) return parsed.result;
  return applySettings(admin, { "backups.daily": parsed.data.daily, "backups.keep": parsed.data.keep });
}

async function applySettings(admin: { id: string; fullName: string; role: string }, next: Partial<Settings>): Promise<ActionResult> {
  try {
    const current = await getSettings();
    const changed = (Object.keys(next) as (keyof Settings)[]).filter((k) => JSON.stringify(current[k]) !== JSON.stringify(next[k]));
    if (!changed.length) return { ok: true, message: "No changes to save." };
    await saveSettings(Object.fromEntries(changed.map((k) => [k, next[k]])) as Partial<Settings>, admin.id);
    if (changed.includes("privacy.sensitive_grid_km")) clearTileCache();
    await audit({
      actor: admin,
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
  const admin = await requireRole("admin");
  const parsed = parseInput(categorySchema, input);
  if (!parsed.success) return parsed.result;
  const d = parsed.data;
  const groups = [...new Set((d.taxonGroups ?? "").split(/[,\n]/).map((s) => s.trim()).filter(Boolean))];
  if (groups.some((g) => !/^[A-Za-z]+$/.test(g))) return fail("Taxon groups are single words such as Aves or Mammalia.", { taxonGroups: "Use class names separated by commas" });
  try {
    const clash = await sql`SELECT 1 FROM animal_categories WHERE lower(name) = lower(${d.name}) AND id IS DISTINCT FROM ${d.id ?? null}`;
    if (clash.length) return fail("Another category already has this name.", { name: "Already used" });
    let id = d.id;
    if (id) {
      await sql`
        UPDATE animal_categories SET name = ${d.name}, description = ${d.description ?? null}, kind = ${d.kind},
               taxon_groups = ${groups}, sort_order = ${d.sortOrder}, is_active = ${d.isActive}
         WHERE id = ${id}`;
    } else {
      let slug = slugify(d.name) || "category";
      const [taken] = await sql`SELECT 1 FROM animal_categories WHERE slug = ${slug}`;
      if (taken) slug = `${slug}-${Date.now().toString(36).slice(-4)}`;
      const [row] = await sql<{ id: number }[]>`
        INSERT INTO animal_categories (slug, name, description, kind, taxon_groups, sort_order, is_active)
        VALUES (${slug}, ${d.name}, ${d.description ?? null}, ${d.kind}, ${groups}, ${d.sortOrder}, ${d.isActive})
        RETURNING id`;
      id = row.id;
    }
    // Species in the listed classes that have no category yet join this one.
    const assigned = groups.length
      ? await sql`UPDATE species SET category_id = ${id} WHERE category_id IS NULL AND class_name = ANY(${groups})`
      : { count: 0 };
    if (assigned.count) await sql`UPDATE observations o SET category_id = s.category_id FROM species s WHERE s.id = o.species_id AND o.category_id IS NULL AND s.category_id = ${id}`;
    await audit({ actor: admin, action: d.id ? "category.updated" : "category.created", entityType: "animal_category", entityId: id, summary: `${d.id ? "Updated" : "Created"} animal category "${d.name}"${assigned.count ? ` and assigned ${assigned.count} species` : ""}` });
    return { ok: true, message: assigned.count ? `Saved. ${assigned.count} uncategorized species were added to it.` : "Category saved." };
  } catch (err) {
    return unexpected(err, "saveCategory");
  }
}

export async function deleteCategory(id: number): Promise<ActionResult> {
  const admin = await requireRole("admin");
  const [c] = await sql<{ name: string; species: number; records: number }[]>`
    SELECT c.name, (SELECT count(*)::int FROM species s WHERE s.category_id = c.id) AS species,
           (SELECT count(*)::int FROM observations o WHERE o.category_id = c.id) AS records
      FROM animal_categories c WHERE c.id = ${id}`;
  if (!c) return fail("Category not found.");
  if (c.species || c.records) return fail(`"${c.name}" is used by ${c.species.toLocaleString()} species and ${c.records.toLocaleString()} records. Turn it off instead, or move them first.`);
  await sql`DELETE FROM animal_categories WHERE id = ${id}`;
  await audit({ actor: admin, action: "category.deleted", entityType: "animal_category", entityId: id, summary: `Deleted animal category "${c.name}"` });
  return { ok: true, message: `"${c.name}" deleted.` };
}

// --- Geography ----------------------------------------------------------------

export async function reassignAreas(): Promise<ActionResult> {
  const admin = await requireRole("admin");
  const [running] = await sql`SELECT 1 FROM jobs WHERE type = 'refresh_stats' AND status IN ('queued', 'running')`;
  if (running) return fail("Area assignment is already queued or running.");
  await enqueueJob("refresh_stats", {}, admin.id);
  await audit({ actor: admin, action: "job.started", entityType: "job", entityId: "refresh_stats", summary: "Started area assignment and statistics refresh" });
  const worker = await workerStatus();
  return worker.online
    ? { ok: true, message: "Queued. Unplaced records will be matched to their barangay." }
    : { ok: true, message: "Queued, but the worker isn't running. Start it with npm run worker." };
}

// --- Backups ------------------------------------------------------------------

export async function createBackup(): Promise<ActionResult> {
  const admin = await requireRole("admin");
  const [running] = await sql`SELECT 1 FROM jobs WHERE type = 'backup' AND status IN ('queued', 'running')`;
  if (running) return fail("A backup is already queued or running.");
  const id = await queueBackup(admin.id);
  await audit({ actor: admin, action: "backup.started", entityType: "backup", entityId: id, summary: `Started backup #${id}` });
  const worker = await workerStatus();
  return worker.online
    ? { ok: true, message: "Backup started. It usually takes under a minute." }
    : { ok: true, message: "Backup queued, but the worker isn't running. Start it with npm run worker." };
}

export async function verifyBackupNow(id: number): Promise<ActionResult> {
  const admin = await requireRole("admin");
  const [b] = await sql<{ status: string }[]>`SELECT status FROM backups WHERE id = ${id}`;
  if (!b) return fail("Backup not found.");
  if (b.status !== "completed") return fail("Only completed backups can be tested.");
  const [running] = await sql`SELECT 1 FROM jobs WHERE type = 'backup' AND status IN ('queued', 'running')`;
  if (running) return fail("Another backup task is running. Try again when it finishes.");
  await enqueueJob("backup", { backupId: id, verify: true }, admin.id);
  await audit({ actor: admin, action: "backup.verify_started", entityType: "backup", entityId: id, summary: `Started a test restore of backup #${id}` });
  return { ok: true, message: "Test restore started. The result appears here when it finishes." };
}

export async function deleteBackup(id: number): Promise<ActionResult> {
  const admin = await requireRole("admin");
  const [b] = await sql<{ file_name: string; file_path: string; status: string }[]>`SELECT file_name, file_path, status FROM backups WHERE id = ${id}`;
  if (!b) return fail("Backup not found.");
  const [{ n }] = await sql<{ n: number }[]>`SELECT count(*)::int AS n FROM backups WHERE status = 'completed' AND id <> ${id}`;
  if (b.status === "completed" && n === 0) return fail("This is the only completed backup. Make a new one before deleting it.");
  if (b.file_path.startsWith(BACKUP_DIR)) fs.rmSync(b.file_path, { force: true });
  await sql`DELETE FROM backups WHERE id = ${id}`;
  await audit({ actor: admin, action: "backup.deleted", entityType: "backup", entityId: id, summary: `Deleted backup ${b.file_name}` });
  return { ok: true, message: "Backup deleted." };
}

/** A completed backup's file, for download. Every download is written to the audit log. */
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

/** Replaces the site logo with an image cropped to a circle in the browser. */
export async function setLogo(user: SessionUser, fileName: string, data: Buffer): Promise<ActionResult<{ url: string }>> {
  const saved = await saveSquareImage(user, "site_logo", "site", fileName, data);
  const previous = (await getSettings())["site.logo"];
  await saveSettings({ "site.logo": saved.id }, user.id);
  if (previous) await deleteAttachment(previous);
  await audit({ actor: user, action: "settings.logo_updated", entityType: "settings", summary: "Changed the site logo" });
  return { ok: true, message: "Logo updated. It now appears across the site.", data: { url: saved.url } };
}

/** Goes back to the built-in PawMap logo. */
export async function removeLogo(): Promise<ActionResult> {
  const user = await requireRole("admin");
  const previous = (await getSettings())["site.logo"];
  if (!previous) return { ok: true, message: "The built-in logo is already in use." };
  await saveSettings({ "site.logo": "" }, user.id);
  await deleteAttachment(previous);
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

  const pattern = q ? likePattern(q) : null;
  const [rows, matches] = await Promise.all([
    pattern ? Promise.resolve([] as Row[]) : children(level, parent[0], parent[1]),
    pattern
      ? sql<{ level: Level; code: string; name: string; context: string }[]>`
          (SELECT 'region' AS level, code, name, '' AS context FROM regions WHERE name ILIKE ${pattern} LIMIT 10)
          UNION ALL
          (SELECT 'province', p.code, p.name, r.name FROM provinces p JOIN regions r ON r.code = p.region_code WHERE p.name ILIKE ${pattern} LIMIT 20)
          UNION ALL
          (SELECT 'city', c.code, c.name, p.name FROM cities c JOIN provinces p ON p.code = c.province_code WHERE c.name ILIKE ${pattern} LIMIT 30)
          UNION ALL
          (SELECT 'barangay', b.code, b.name, c.name || ', ' || p.name FROM barangays b JOIN cities c ON c.code = b.city_code JOIN provinces p ON p.code = c.province_code
            WHERE b.name ILIKE ${pattern} ORDER BY b.name LIMIT 40)`
      : Promise.resolve([]),
  ]);
  return { totals, path, level, rows, matches };
}
