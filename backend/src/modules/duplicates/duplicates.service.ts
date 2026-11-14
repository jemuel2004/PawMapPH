import { z } from "zod";
import { fail, parseInput, type ActionResult } from "@pawmap/shared/action";
import { audit } from "@/lib/audit";
import { requireRole } from "@/lib/auth";
import { sql } from "@/config/database";
import { clearTileCache } from "@/lib/map-tiles";
import { readListParams } from "@pawmap/shared/list-params";

/**
 * Resolves observation duplicate candidates. "merge" archives the newer record
 * (record_b) and points it at the original, so it disappears from maps and
 * counts but stays traceable. "dismiss" marks the pair as not a duplicate.
 */
export async function resolveDuplicates(input: Record<string, unknown>): Promise<ActionResult> {
  const admin = await requireRole("admin");
  const parsed = parseInput(
    z.object({
      ids: z.preprocess((v) => (Array.isArray(v) ? v : typeof v === "string" ? v.split(",") : []), z.array(z.string().regex(/^\d+$/)).min(1, "Select at least one pair").max(500)),
      status: z.enum(["merge", "dismiss"]),
    }),
    input,
  );
  if (!parsed.success) return parsed.result;
  const { ids, status } = parsed.data;
  const pairs = await sql<{ id: number; entity_type: string; record_a: string; record_b: string }[]>`
    SELECT id, entity_type, record_a::text, record_b::text FROM duplicate_candidates
     WHERE id = ANY(${ids}::int[]) AND status = 'pending'`;
  if (!pairs.length) return fail("These pairs were already resolved.");
  if (pairs.some((p) => p.entity_type !== "observation") && status === "merge") {
    return fail("Merge rescue reports from the report page, so the reporter is told.");
  }
  await sql.begin(async (tx) => {
    if (status === "merge") {
      for (const p of pairs) {
        await tx`
          UPDATE observations SET status = 'archived', duplicate_of = ${p.record_a}
           WHERE id = ${p.record_b} AND status = 'active'`;
      }
    }
    await tx`
      UPDATE duplicate_candidates SET status = ${status === "merge" ? "merged" : "dismissed"}, resolved_by = ${admin.id}, resolved_at = now()
       WHERE id = ANY(${pairs.map((p) => p.id)}::int[])`;
    if (status === "merge") {
      // Pairs that pointed at a record we just archived are no longer meaningful.
      await tx`
        UPDATE duplicate_candidates SET status = 'dismissed', resolved_by = ${admin.id}, resolved_at = now(),
               resolution_note = 'One of the records was merged elsewhere'
         WHERE entity_type = 'observation' AND status = 'pending'
           AND (record_a = ANY(${pairs.map((p) => p.record_b)}::bigint[]) OR record_b = ANY(${pairs.map((p) => p.record_b)}::bigint[]))`;
    }
  });
  if (status === "merge") {
    await sql`SELECT refresh_species_stats()`;
    clearTileCache();
  }
  await audit({
    actor: admin, action: `duplicates.${status === "merge" ? "merged" : "dismissed"}`, entityType: "duplicate_candidate",
    entityId: pairs.length === 1 ? pairs[0].id : null,
    summary: status === "merge" ? `Merged ${pairs.length} duplicate record pair${pairs.length === 1 ? "" : "s"}` : `Marked ${pairs.length} pair${pairs.length === 1 ? "" : "s"} as not duplicates`,
    details: { pairs: pairs.slice(0, 50).map((p) => [p.record_a, p.record_b]) },
  });
  return {
    ok: true,
    message: status === "merge"
      ? `${pairs.length} duplicate${pairs.length === 1 ? "" : "s"} archived. The originals were kept.`
      : `${pairs.length} pair${pairs.length === 1 ? "" : "s"} marked as different records.`,
  };
}

/** Data for /admin/duplicates. */
export async function adminList(sp: Record<string, string | undefined>) {
  type Side = { id: string; name: string; sci: string; date: string | null; lat: number; lng: number; observer: string | null; source: string; dataset: string | null; place: string | null };
  const p = readListParams(sp, { sorts: ["score"] as const, defaultSort: "score", sizes: [25, 50] });
  const entity = p.get("entity") === "rescue_report" ? "rescue_report" : "observation";
  const status = p.get("status") ?? "pending";
  const minScore = Number(p.get("min") ?? 0);
  const record = p.get("record");

  const [counts] = await sql<{ observations: number; rescues: number }[]>`
    SELECT count(*) FILTER (WHERE entity_type = 'observation' AND status = 'pending')::int AS observations,
           count(*) FILTER (WHERE entity_type = 'rescue_report' AND status = 'pending')::int AS rescues
      FROM duplicate_candidates`;
  const where = sql`
    d.entity_type = ${entity} AND d.status = ${["pending", "merged", "dismissed"].includes(status) ? status : "pending"}
    ${minScore ? sql`AND d.score >= ${minScore}` : sql``}
    ${record && /^\d+$/.test(record) ? sql`AND (d.record_a = ${record} OR d.record_b = ${record})` : sql``}`;
  const [{ total }] = await sql<{ total: number }[]>`SELECT count(*)::int AS total FROM duplicate_candidates d WHERE ${where}`;

  const side = (alias: "a" | "b") => sql.unsafe(`
    json_build_object('id', ${alias}.id::text, 'name', coalesce(s${alias}.common_name, ${alias}.common_name, ${alias}.scientific_name),
      'sci', ${alias}.scientific_name, 'date', ${alias}.observed_on, 'lat', ${alias}.latitude, 'lng', ${alias}.longitude,
      'observer', ${alias}.recorded_by, 'source', ds${alias}.name, 'dataset', ${alias}.dataset_name,
      'place', concat_ws(', ', c${alias}.name, p${alias}.name))`);

  const obsRows = entity === "observation"
    ? await sql<{ id: number; score: number; distance_m: number; reasons: string[]; status: string; resolved_at: Date | null; a: Side; b: Side }[]>`
        SELECT d.id, d.score, d.distance_m, d.reasons, d.status, d.resolved_at, ${side("a")} AS a, ${side("b")} AS b
          FROM duplicate_candidates d
          JOIN observations a ON a.id = d.record_a JOIN observations b ON b.id = d.record_b
          LEFT JOIN species sa ON sa.id = a.species_id LEFT JOIN species sb ON sb.id = b.species_id
          JOIN data_sources dsa ON dsa.id = a.source_id JOIN data_sources dsb ON dsb.id = b.source_id
          LEFT JOIN cities ca ON ca.code = a.city_code LEFT JOIN cities cb ON cb.code = b.city_code
          LEFT JOIN provinces pa ON pa.code = a.province_code LEFT JOIN provinces pb ON pb.code = b.province_code
         WHERE ${where}
         ORDER BY d.score DESC, d.id
         LIMIT ${p.size} OFFSET ${p.offset}`
    : [];
  const rescueRows = entity === "rescue_report"
    ? await sql<{ id: number; score: number; reasons: string[]; status: string; a_id: number; a_ref: string; a_status: string; a_created: Date; b_id: number; b_ref: string; b_status: string; b_created: Date; a_desc: string; b_desc: string }[]>`
        SELECT d.id, d.score, d.reasons, d.status, a.id AS a_id, a.reference_code AS a_ref, a.status AS a_status, a.created_at AS a_created,
               b.id AS b_id, b.reference_code AS b_ref, b.status AS b_status, b.created_at AS b_created,
               left(a.description, 160) AS a_desc, left(b.description, 160) AS b_desc
          FROM duplicate_candidates d
          JOIN rescue_reports a ON a.id = d.record_a JOIN rescue_reports b ON b.id = d.record_b
         WHERE ${where} ORDER BY d.score DESC LIMIT ${p.size} OFFSET ${p.offset}`
    : [];
  return { counts, total, obsRows, rescueRows };
}
