import { randomUUID } from "node:crypto";
import path from "node:path";
import { stringify } from "csv-stringify";
import { fail, parseInput, unexpected, type ActionResult } from "@pawmap/shared/action";
import { audit } from "@/lib/audit";
import { requireRole, type SessionUser } from "@/lib/auth";
import { sql } from "@/config/database";
import { enqueueJob, type JobType } from "@/lib/jobs/queue";
import { slugify } from "@pawmap/shared/text";
import { getSettings } from "@/lib/settings";
import { storage } from "@/lib/storage";
import { HttpError, notFound } from "@/utils/http-error";
import { sourceSchema } from "./datasets.validation";

export async function cancelImport(id: number): Promise<ActionResult> {
  const admin = await requireRole("admin");
  const [job] = await sql<{ id: number; status: string; job_id: number | null; file_name: string }[]>`
    SELECT id, status, job_id, file_name FROM import_jobs WHERE id = ${id}`;
  if (!job) return fail("Import not found.");
  if (job.status === "queued") {
    await sql`UPDATE import_jobs SET status = 'cancelled', finished_at = now() WHERE id = ${id}`;
    if (job.job_id) await sql`UPDATE jobs SET status = 'cancelled', finished_at = now() WHERE id = ${job.job_id} AND status = 'queued'`;
  } else if (job.status === "running") {
    // The worker checks this flag after each batch and stops cleanly.
    await sql`UPDATE import_jobs SET cancel_requested = true WHERE id = ${id}`;
  } else {
    return fail("This import has already finished.");
  }
  await audit({ actor: admin, action: "dataset.import_cancelled", entityType: "import_job", entityId: id, summary: `Cancelled import of ${job.file_name}` });
  return { ok: true, message: job.status === "running" ? "Stopping after the current batch. Rows already saved are kept." : "Import cancelled." };
}

export async function rerunImport(id: number, dryRun: boolean): Promise<ActionResult> {
  const admin = await requireRole("admin");
  const [old] = await sql<{ source_id: number; file_name: string; file_key: string; file_size: number; file_format: string; mode: string; column_mapping: unknown }[]>`
    SELECT source_id, file_name, file_key, file_size, file_format, mode, column_mapping FROM import_jobs WHERE id = ${id}`;
  if (!old) return fail("Import not found.");
  const [job] = await sql<{ id: number }[]>`
    INSERT INTO import_jobs (source_id, file_name, file_key, file_size, file_format, mode, dry_run, column_mapping, created_by, notes)
    VALUES (${old.source_id}, ${old.file_name}, ${old.file_key}, ${old.file_size}, ${old.file_format}, ${old.mode}, ${dryRun},
            ${old.column_mapping ? sql.json(old.column_mapping as never) : null}, ${admin.id}, ${`Re-run of import #${id}`})
    RETURNING id`;
  const jobId = await enqueueJob("import", { importJobId: job.id }, admin.id);
  await sql`UPDATE import_jobs SET job_id = ${jobId} WHERE id = ${job.id}`;
  await audit({ actor: admin, action: "dataset.import_started", entityType: "import_job", entityId: job.id, summary: `${dryRun ? "Validating" : "Re-importing"} ${old.file_name} (from import #${id})` });
  return { ok: true, message: dryRun ? "Validation queued." : "Import queued.", redirect: `/admin/datasets/imports/${job.id}` };
}

export async function saveSource(input: Record<string, unknown>): Promise<ActionResult> {
  const admin = await requireRole("admin");
  const parsed = parseInput(sourceSchema, input);
  if (!parsed.success) return parsed.result;
  const d = parsed.data;
  if (d.recordUrlTemplate && !d.recordUrlTemplate.includes("{id}")) {
    return fail("The record link template must contain {id}.", { recordUrlTemplate: "Include {id} where the record ID goes" });
  }
  try {
    if (d.id) {
      await sql`
        UPDATE data_sources SET name = ${d.name}, source_type = ${d.sourceType}, publisher = ${d.publisher}, description = ${d.description},
               url = ${d.url}, license = ${d.license}, license_url = ${d.licenseUrl}, citation = ${d.citation},
               record_url_template = ${d.recordUrlTemplate}, is_active = ${d.isActive}
         WHERE id = ${d.id}`;
      await audit({ actor: admin, action: "source.updated", entityType: "data_source", entityId: d.id, summary: `Updated data source ${d.name}` });
    } else {
      let slug = slugify(d.name);
      const [taken] = await sql`SELECT 1 FROM data_sources WHERE slug = ${slug}`;
      if (taken) slug = `${slug}-${Date.now().toString(36)}`;
      const [row] = await sql<{ id: number }[]>`
        INSERT INTO data_sources (name, slug, source_type, publisher, description, url, license, license_url, citation, record_url_template, is_active, created_by)
        VALUES (${d.name}, ${slug}, ${d.sourceType}, ${d.publisher}, ${d.description}, ${d.url}, ${d.license}, ${d.licenseUrl},
                ${d.citation}, ${d.recordUrlTemplate}, ${d.isActive}, ${admin.id})
        RETURNING id`;
      await audit({ actor: admin, action: "source.created", entityType: "data_source", entityId: row.id, summary: `Added data source ${d.name}` });
    }
    return { ok: true, message: d.id ? "Data source saved." : "Data source added." };
  } catch (err) {
    return unexpected(err, "saveSource");
  }
}

export async function deleteSource(id: number): Promise<ActionResult> {
  const admin = await requireRole("admin");
  const [use] = await sql<{ n: number }[]>`
    SELECT ((SELECT count(*) FROM observations WHERE source_id = ${id}) + (SELECT count(*) FROM import_jobs WHERE source_id = ${id})
          + (SELECT count(*) FROM vet_services WHERE source_id = ${id}) + (SELECT count(*) FROM shelters WHERE source_id = ${id}))::int AS n`;
  if (use.n > 0) return fail("This source has records or imports linked to it. Mark it inactive instead, so its history stays traceable.");
  const [row] = await sql<{ name: string }[]>`DELETE FROM data_sources WHERE id = ${id} RETURNING name`;
  if (!row) return fail("Source not found.");
  await audit({ actor: admin, action: "source.deleted", entityType: "data_source", entityId: id, summary: `Deleted data source ${row.name}` });
  return { ok: true, message: `Deleted ${row.name}.` };
}

const JOB_LABELS: Partial<Record<JobType, string>> = {
  duplicate_scan: "Duplicate scan",
  refresh_stats: "Statistics refresh",
  enrich_species: "Species information lookup",
  species_photos: "Species photo search",
};

export async function startMaintenanceJob(type: "duplicate_scan" | "refresh_stats" | "enrich_species" | "species_photos", entity?: "observation" | "rescue_report"): Promise<ActionResult> {
  const admin = await requireRole("admin");
  const [running] = await sql`SELECT 1 FROM jobs WHERE type = ${type} AND status IN ('queued', 'running')`;
  if (running) return fail(`A ${JOB_LABELS[type]?.toLowerCase()} is already queued or running.`);
  await enqueueJob(type, type === "enrich_species" ? { limit: 300 } : type === "duplicate_scan" ? { entity: entity ?? "observation" } : {}, admin.id);
  await audit({ actor: admin, action: "job.started", entityType: "job", entityId: type, summary: `Started ${JOB_LABELS[type]?.toLowerCase()}` });
  return { ok: true, message: `${JOB_LABELS[type]} queued. It runs in the background worker.` };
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

  const [job] = await sql<{ id: number }[]>`
    INSERT INTO import_jobs (source_id, file_name, file_key, file_size, file_format, mode, dry_run, column_mapping, created_by)
    VALUES (${source.id}, ${file.filename.slice(0, 200)}, ${file.result.key}, ${file.result.size}, ${format}, ${mode}, ${dryRun},
            ${mapping ? sql.json(mapping) : null}, ${user.id})
    RETURNING id`;
  const jobId = await enqueueJob("import", { importJobId: job.id }, user.id);
  await sql`UPDATE import_jobs SET job_id = ${jobId} WHERE id = ${job.id}`;
  await audit({
    actor: user, action: dryRun ? "dataset.validation_started" : "dataset.import_started", entityType: "import_job", entityId: job.id,
    summary: `${dryRun ? "Started validating" : "Started importing"} ${file.filename} (${(file.result.size / 1024 / 1024).toFixed(1)} MB) into ${source.name}`,
  });
  return { id: job.id };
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
  const csv = stringify({ header: true, bom: true, columns: ["row_number", "field", "code", "message", "original_row"] });
  (async () => {
    try {
      for await (const rows of sql`
        SELECT row_number, field, code, message, raw::text AS original_row FROM import_errors
         WHERE import_job_id = ${id} ORDER BY row_number`.cursor(1000)) {
        for (const r of rows) csv.write(r);
      }
      csv.end();
    } catch (err) {
      csv.destroy(err as Error);
    }
  })();
  return csv;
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
    SELECT ds.*,
           (SELECT count(*)::int FROM observations o WHERE o.source_id = ds.id) AS records,
           ((SELECT count(*) FROM vet_services v WHERE v.source_id = ds.id) + (SELECT count(*) FROM shelters s WHERE s.source_id = ds.id))::int AS listings,
           (SELECT count(*)::int FROM import_jobs i WHERE i.source_id = ds.id AND NOT i.dry_run) AS imports,
           (SELECT max(i.created_at) FROM import_jobs i WHERE i.source_id = ds.id) AS last_import,
           (SELECT json_agg(x ORDER BY x.n DESC) FROM (
              SELECT coalesce(o.license, 'Not stated') AS license, count(*)::int AS n FROM observations o WHERE o.source_id = ds.id GROUP BY 1
            ) x) AS licenses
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
  const page = Math.max(1, Number(pageRaw) || 1);
  const [codes, errors] = await Promise.all([
    sql<{ code: string; n: number }[]>`SELECT code, count(*)::int AS n FROM import_errors WHERE import_job_id = ${job.id} GROUP BY code ORDER BY n DESC`,
    sql<{ id: number; row_number: number; field: string | null; code: string; message: string }[]>`
      SELECT id, row_number, field, code, message FROM import_errors
       WHERE import_job_id = ${job.id} ${code ? sql`AND code = ${code}` : sql``}
       ORDER BY row_number LIMIT 50 OFFSET ${(page - 1) * 50}`,
  ]);
  return { job, codes, errors };
}
