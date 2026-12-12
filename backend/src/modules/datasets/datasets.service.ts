import { randomUUID } from "node:crypto";
import path from "node:path";
import { conflict, fail, parseInput, refuse, unexpected, type ActionResult } from "@pawmap/shared/action";
import type { Permission } from "@pawmap/shared/permissions";
import { audit } from "@/lib/audit";
import { requirePermission, type SessionUser } from "@/lib/auth";
import { sql, takeTurns } from "@/config/database";
import { enqueueJob, oneAtATime } from "@/lib/jobs/queue";
import { slugify } from "@pawmap/shared/text";
import { getSettings } from "@/lib/settings";
import { storage } from "@/lib/storage";
import { csvOf } from "@/utils/csv";
import { HttpError, notFound } from "@/utils/http-error";
import { sourceSchema } from "./datasets.validation";

export async function cancelImport(id: number): Promise<ActionResult> {
  const user = await requirePermission("datasets.manage");
  const job = await sql.begin(async (tx) => {
    const [job] = await tx<{ id: number; status: string; job_id: number | null; file_name: string }[]>`
      SELECT id, status, job_id, file_name FROM import_jobs WHERE id = ${id} FOR UPDATE`;
    if (!job) throw refuse("Import not found.");
    if (job.status === "queued") {
      await tx`UPDATE import_jobs SET status = 'cancelled', finished_at = now() WHERE id = ${id}`;
      if (job.job_id) await tx`UPDATE jobs SET status = 'cancelled', finished_at = now() WHERE id = ${job.job_id} AND status = 'queued'`;
    } else if (job.status === "running") {
      // The worker checks this flag after each batch and stops cleanly.
      await tx`UPDATE import_jobs SET cancel_requested = true WHERE id = ${id}`;
    } else {
      throw conflict("This import has already finished.");
    }
    return job;
  });
  await audit({ actor: user, action: "dataset.import_cancelled", entityType: "import_job", entityId: id, summary: `Cancelled import of ${job.file_name}` });
  return { ok: true, message: job.status === "running" ? "Stopping after the current batch. Rows already saved are kept." : "Import cancelled." };
}

type NewImport = {
  source_id: number; file_name: string; file_key: string; file_size: number; file_format: string; mode: string;
  column_mapping: unknown; dryRun: boolean; notes: string | null;
};

/** Stores an import and hands it to the worker, both or neither. */
function startImport(i: NewImport, userId: string) {
  return sql.begin(async (tx) => {
    const [job] = await tx<{ id: number }[]>`
      INSERT INTO import_jobs (source_id, file_name, file_key, file_size, file_format, mode, dry_run, column_mapping, created_by, notes)
      VALUES (${i.source_id}, ${i.file_name}, ${i.file_key}, ${i.file_size}, ${i.file_format}, ${i.mode}, ${i.dryRun},
              ${i.column_mapping ? tx.json(i.column_mapping as never) : null}, ${userId}, ${i.notes})
      RETURNING id`;
    const jobId = await enqueueJob("import", { importJobId: job.id }, userId, tx);
    await tx`UPDATE import_jobs SET job_id = ${jobId} WHERE id = ${job.id}`;
    return job.id;
  });
}

export async function rerunImport(id: number, dryRun: boolean): Promise<ActionResult> {
  const user = await requirePermission("datasets.manage");
  const [old] = await sql<Omit<NewImport, "dryRun" | "notes">[]>`
    SELECT source_id, file_name, file_key, file_size, file_format, mode, column_mapping FROM import_jobs WHERE id = ${id}`;
  if (!old) return fail("Import not found.");
  if (!(await storage.exists(old.file_key))) return fail("The original file is no longer stored. Upload it again instead.");
  const jobId = await startImport({ ...old, dryRun, notes: `Re-run of import #${id}` }, user.id);
  await audit({ actor: user, action: "dataset.import_started", entityType: "import_job", entityId: jobId, summary: `${dryRun ? "Validating" : "Re-importing"} ${old.file_name} (from import #${id})` });
  return { ok: true, message: dryRun ? "Validation queued." : "Import queued.", redirect: `/admin/datasets/imports/${jobId}` };
}

export async function saveSource(input: Record<string, unknown>): Promise<ActionResult> {
  const user = await requirePermission("datasets.manage");
  const parsed = parseInput(sourceSchema, input);
  if (!parsed.success) return parsed.result;
  const d = parsed.data;
  if (d.recordUrlTemplate && !d.recordUrlTemplate.includes("{id}")) {
    return fail("The record link template must contain {id}.", { recordUrlTemplate: "Include {id} where the record ID goes" });
  }
  try {
    if (d.id) {
      const updated = await sql`
        UPDATE data_sources SET name = ${d.name}, source_type = ${d.sourceType}, publisher = ${d.publisher}, description = ${d.description},
               url = ${d.url}, license = ${d.license}, license_url = ${d.licenseUrl}, citation = ${d.citation},
               record_url_template = ${d.recordUrlTemplate}, is_active = ${d.isActive}
         WHERE id = ${d.id}`;
      if (!updated.count) return fail("Source not found.");
      await audit({ actor: user, action: "source.updated", entityType: "data_source", entityId: d.id, summary: `Updated data source ${d.name}` });
    } else {
      const id = await sql.begin(async (tx) => {
        await takeTurns(tx, "data-source");
        let slug = slugify(d.name) || "source";
        const [taken] = await tx<{ same_name: boolean }[]>`
          SELECT lower(name) = lower(${d.name}) AS same_name FROM data_sources WHERE slug = ${slug} OR lower(name) = lower(${d.name}) ORDER BY 1 DESC LIMIT 1`;
        if (taken?.same_name) throw refuse("There is already a data source with this name.", { name: "Already used" });
        if (taken) slug = `${slug}-${Date.now().toString(36)}`;
        const [row] = await tx<{ id: number }[]>`
          INSERT INTO data_sources (name, slug, source_type, publisher, description, url, license, license_url, citation, record_url_template, is_active, created_by)
          VALUES (${d.name}, ${slug}, ${d.sourceType}, ${d.publisher}, ${d.description}, ${d.url}, ${d.license}, ${d.licenseUrl},
                  ${d.citation}, ${d.recordUrlTemplate}, ${d.isActive}, ${user.id})
          RETURNING id`;
        return row.id;
      });
      await audit({ actor: user, action: "source.created", entityType: "data_source", entityId: id, summary: `Added data source ${d.name}` });
    }
    return { ok: true, message: d.id ? "Data source saved." : "Data source added." };
  } catch (err) {
    return unexpected(err, "saveSource");
  }
}

const SOURCE_IN_USE = "This source has records or imports linked to it. Mark it inactive instead, so its history stays traceable.";

export async function deleteSource(id: number): Promise<ActionResult> {
  const user = await requirePermission("datasets.manage");
  const [use] = await sql<{ used: boolean }[]>`
    SELECT (EXISTS (SELECT 1 FROM observations WHERE source_id = ${id}) OR EXISTS (SELECT 1 FROM import_jobs WHERE source_id = ${id})
         OR EXISTS (SELECT 1 FROM vet_services WHERE source_id = ${id}) OR EXISTS (SELECT 1 FROM shelters WHERE source_id = ${id})) AS used`;
  if (use.used) return fail(SOURCE_IN_USE);
  try {
    const [row] = await sql<{ name: string }[]>`DELETE FROM data_sources WHERE id = ${id} RETURNING name`;
    if (!row) return fail("Source not found.");
    await audit({ actor: user, action: "source.deleted", entityType: "data_source", entityId: id, summary: `Deleted data source ${row.name}` });
    return { ok: true, message: `Deleted ${row.name}.` };
  } catch (err) {
    // Something started using it a moment ago.
    if ((err as { code?: string }).code === "23503") return fail(SOURCE_IN_USE);
    return unexpected(err, "deleteSource");
  }
}

type MaintenanceJob = "duplicate_scan" | "refresh_stats" | "enrich_species" | "species_photos";
const JOBS: Record<MaintenanceJob, { label: string; also?: Permission }> = {
  duplicate_scan: { label: "Duplicate scan" },
  refresh_stats: { label: "Statistics refresh" },
  enrich_species: { label: "Species information lookup", also: "species.edit" },
  species_photos: { label: "Species photo search", also: "species.edit" },
};

/** Background work someone can start. Besides dataset managers, people can start the jobs that serve their own area. */
export async function startMaintenanceJob(type: MaintenanceJob, entity: "observation" | "rescue_report" = "observation"): Promise<ActionResult> {
  const also = type === "duplicate_scan" ? (entity === "rescue_report" ? "rescues.approve" : "records.approve") : JOBS[type].also;
  const user = await requirePermission("datasets.manage", ...(also ? [also] : []));
  const { label } = JOBS[type];
  const payload = type === "enrich_species" ? { limit: 300 } : type === "duplicate_scan" ? { entity } : {};
  const id = await oneAtATime(type, (tx) => enqueueJob(type, payload, user.id, tx));
  if (!id) return fail(`A ${label.toLowerCase()} is already queued or running.`);
  await audit({ actor: user, action: "job.started", entityType: "job", entityId: type, summary: `Started ${label.toLowerCase()}` });
  return { ok: true, message: `${label} queued. It runs in the background worker.` };
}

// --- Import upload, status and downloads (used by the import screens) ------

type StoredUpload = { key: string; size: number; ext: string };

/**
 * Registers an uploaded dataset file (already streamed into storage) and
 * queues the import for the background worker.
 */
export async function queueImport(user: SessionUser, fields: Record<string, string>, file: { filename: string; result: StoredUpload; truncated: boolean } | null) {
  const settings = await getSettings();
  const discard = () => (file ? storage.delete(file.result.key).catch(() => {}) : Promise.resolve());
  const reject = async (status: number, message: string) => {
    await discard();
    throw new HttpError(status, message);
  };
  if (!file || file.result.size === 0) return reject(400, "Choose a file to import.");
  if (file.truncated) return reject(413, `The file is larger than ${settings["imports.max_file_mb"]} MB. Split the file and import the parts.`);
  const format = file.result.ext === ".csv" || file.result.ext === ".txt" ? "csv" : file.result.ext === ".geojson" || file.result.ext === ".json" ? "geojson" : null;
  if (!format) return reject(415, "Only CSV and GeoJSON files can be imported.");
  let mapping: Record<string, string> | null = null;
  try {
    mapping = fields.mapping ? JSON.parse(fields.mapping) : null;
  } catch {
    return reject(400, "The column mapping is invalid.");
  }
  const [source] = await sql<{ id: number; name: string }[]>`SELECT id, name FROM data_sources WHERE id = ${Number(fields.sourceId) || 0} AND is_active`;
  if (!source) return reject(400, "Choose the data source this file comes from.");
  const mode = fields.mode === "insert" ? "insert" : "upsert";
  const dryRun = fields.dryRun === "true";

  let id: number;
  try {
    id = await startImport({
      source_id: source.id, file_name: file.filename.slice(0, 200), file_key: file.result.key, file_size: file.result.size, file_format: format,
      mode, column_mapping: mapping, dryRun, notes: null,
    }, user.id);
  } catch (err) {
    await discard();
    throw err;
  }
  await audit({
    actor: user, action: dryRun ? "dataset.validation_started" : "dataset.import_started", entityType: "import_job", entityId: id,
    summary: `${dryRun ? "Started validating" : "Started importing"} ${file.filename} (${(file.result.size / 1024 / 1024).toFixed(1)} MB) into ${source.name}`,
  });
  return { id };
}

/** Storage key for a new import file, keeping its extension. */
export function importKey(filename: string) {
  const ext = path.extname(filename).toLowerCase();
  return { key: `imports/${new Date().toISOString().slice(0, 7)}/${randomUUID()}${ext}`, ext };
}

/** Live status of an import, polled by the import page. */
export async function importStatus(id: number) {
  const [row] = await sql`
    SELECT ij.id, ij.status, ij.total_rows, ij.processed_rows, ij.inserted_rows, ij.updated_rows, ij.skipped_rows,
           ij.error_rows, ij.duplicate_rows, ij.error_message, ij.started_at, ij.finished_at, ij.cancel_requested,
           j.progress, j.message, j.status AS job_status
      FROM import_jobs ij LEFT JOIN jobs j ON j.id = ij.job_id
     WHERE ij.id = ${id}`;
  if (!row) throw notFound("Import not found");
  return row;
}

/** Rejected rows as CSV, so the source file can be fixed and re-imported. */
export function importErrorsCsv(id: number) {
  const rows = sql`
    SELECT row_number, field, code, message, raw::text AS original_row FROM import_errors
     WHERE import_job_id = ${id} ORDER BY row_number`.cursor(1000);
  return csvOf(rows, ["row_number", "field", "code", "message", "original_row"]);
}

/** The original uploaded file (kept for traceability). */
export async function importFile(id: number) {
  const [job] = await sql<{ file_key: string; file_name: string; file_format: string }[]>`SELECT file_key, file_name, file_format FROM import_jobs WHERE id = ${id}`;
  if (!job || !(await storage.exists(job.file_key))) throw notFound("File not found");
  return { stream: storage.createReadStream(job.file_key), name: job.file_name, contentType: job.file_format === "csv" ? "text/csv" : "application/geo+json" };
}

/** Data for /admin/datasets. */
export async function overview() {
  const [sources, imports, [totals], settings] = await Promise.all([
    sql<{ id: number; name: string; license: string | null }[]>`SELECT id, name, license FROM data_sources WHERE is_active ORDER BY name`,
    sql<{ id: number; file_name: string; file_size: number; source: string; status: string; dry_run: boolean; processed_rows: number; inserted_rows: number; updated_rows: number; error_rows: number; created_at: Date; started_at: Date | null; finished_at: Date | null; by: string | null }[]>`
      SELECT ij.id, ij.file_name, ij.file_size, ds.name AS source, ij.status, ij.dry_run, ij.processed_rows, ij.inserted_rows,
             ij.updated_rows, ij.error_rows, ij.created_at, ij.started_at, ij.finished_at, u.full_name AS by
        FROM import_jobs ij JOIN data_sources ds ON ds.id = ij.source_id LEFT JOIN users u ON u.id = ij.created_by
       ORDER BY ij.created_at DESC LIMIT 30`,
    sql<{ records: number; sources: number; imports: number; rejected: number }[]>`
      SELECT (SELECT count(*)::int FROM observations) AS records,
             (SELECT count(DISTINCT source_id)::int FROM observations) AS sources,
             (SELECT count(*)::int FROM import_jobs WHERE NOT dry_run AND status IN ('completed', 'completed_with_errors')) AS imports,
             (SELECT coalesce(sum(error_rows), 0)::int FROM import_jobs WHERE NOT dry_run) AS rejected`,
    getSettings(),
  ]);
  return { sources, imports, totals, maxMb: settings["imports.max_file_mb"] };
}

/** Data for /admin/datasets/jobs. */
export async function jobs() {
  const jobs = await sql<{ id: number; type: string; status: string; progress: number | null; message: string | null; created_at: Date; started_at: Date | null; finished_at: Date | null; by: string | null }[]>`
    SELECT j.id, j.type, j.status, j.progress, j.message, j.created_at, j.started_at, j.finished_at, u.full_name AS by
      FROM jobs j LEFT JOIN users u ON u.id = j.created_by ORDER BY j.created_at DESC LIMIT 40`;
  return { jobs };
}

/** Data for /admin/datasets/sources. */
export async function sources() {
  type SourceValues = { [key: string]: unknown };
  const sources = await sql<(SourceValues & { retrieved_at: Date | null; records: number; listings: number; imports: number; last_import: Date | null; licenses: { license: string; n: number }[] | null })[]>`
    WITH used AS (
      SELECT source_id, coalesce(license, 'Not stated') AS license, count(*)::int AS n FROM observations GROUP BY 1, 2
    )
    SELECT ds.*,
           (SELECT coalesce(sum(u.n), 0)::int FROM used u WHERE u.source_id = ds.id) AS records,
           ((SELECT count(*) FROM vet_services v WHERE v.source_id = ds.id) + (SELECT count(*) FROM shelters s WHERE s.source_id = ds.id))::int AS listings,
           (SELECT count(*)::int FROM import_jobs i WHERE i.source_id = ds.id AND NOT i.dry_run) AS imports,
           (SELECT max(i.created_at) FROM import_jobs i WHERE i.source_id = ds.id) AS last_import,
           (SELECT json_agg(json_build_object('license', u.license, 'n', u.n) ORDER BY u.n DESC) FROM used u WHERE u.source_id = ds.id) AS licenses
      FROM data_sources ds ORDER BY records DESC, ds.name`;
  return { sources };
}

/** Data for /admin/datasets/imports/[id]. */
export async function importDetail(id: number, code: string | undefined, pageRaw: string | undefined) {
  const [job] = await sql<{
    id: number; file_name: string; file_size: number; file_format: string; mode: string; dry_run: boolean; status: string;
    total_rows: number | null; processed_rows: number; inserted_rows: number; updated_rows: number; skipped_rows: number;
    error_rows: number; duplicate_rows: number; error_message: string | null; cancel_requested: boolean; column_mapping: Record<string, string> | null;
    notes: string | null; created_at: Date; started_at: Date | null; finished_at: Date | null; source_id: number; source_name: string;
    source_license: string | null; by: string | null; progress: number | null; message: string | null; job_status: string | null;
  }[]>`
    SELECT ij.*, ds.name AS source_name, ds.license AS source_license, u.full_name AS by, j.progress, j.message, j.status AS job_status
      FROM import_jobs ij JOIN data_sources ds ON ds.id = ij.source_id
      LEFT JOIN users u ON u.id = ij.created_by LEFT JOIN jobs j ON j.id = ij.job_id
     WHERE ij.id = ${id}`;
  if (!job) throw notFound();
  const page = Math.min(100_000, Math.max(1, Math.trunc(Number(pageRaw)) || 1));
  const [codes, errors] = await Promise.all([
    sql<{ code: string; n: number }[]>`SELECT code, count(*)::int AS n FROM import_errors WHERE import_job_id = ${job.id} GROUP BY code ORDER BY n DESC`,
    sql<{ id: number; row_number: number; field: string | null; code: string; message: string }[]>`
      SELECT id, row_number, field, code, message FROM import_errors
       WHERE import_job_id = ${job.id} ${code ? sql`AND code = ${code}` : sql``}
       ORDER BY row_number LIMIT 50 OFFSET ${(page - 1) * 50}`,
  ]);
  return { job, codes, errors };
}
