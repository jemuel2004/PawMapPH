import { z } from "zod";
import { fail, parseInput, refuse, unexpected, type ActionResult } from "@pawmap/shared/action";
import { audit } from "@/lib/audit";
import { requirePermission } from "@/lib/auth";
import { IUCN_LABELS } from "@pawmap/shared/constants";
import { readListParams } from "@pawmap/shared/list-params";
import { sql } from "@/config/database";
import { notFound } from "@/utils/http-error";
import { enrichSpeciesById } from "@/lib/enrich";
import { clearTileCache } from "@/lib/map-tiles";
import { contains } from "@/lib/search";
import { checkbox, optionalEnum, optionalText, optionalUrl } from "@pawmap/shared/validation";

export async function updateSpecies(input: Record<string, unknown>): Promise<ActionResult> {
  const user = await requirePermission("species.edit");
  const parsed = parseInput(
    z.object({
      id: z.coerce.number().int().positive(),
      commonName: optionalText(200),
      localNames: optionalText(300),
      categoryId: z.preprocess((v) => (v === "" ? undefined : v), z.coerce.number().int().positive().optional()),
      iucnStatus: optionalEnum(IUCN_LABELS),
      endemic: z.enum(["", "yes", "no"]).optional(),
      sensitive: checkbox,
      description: optionalText(4000),
      habitat: optionalText(500),
      descriptionSource: optionalUrl,
      imageUrl: optionalUrl,
      imageCredit: optionalText(200),
      imageLicense: optionalText(80),
    }),
    input,
  );
  if (!parsed.success) return parsed.result;
  const d = parsed.data;
  try {
    const { before, updated } = await sql.begin(async (tx) => {
      const [before] = await tx<{ is_sensitive: boolean; scientific_name: string }[]>`
        SELECT is_sensitive, scientific_name FROM species WHERE id = ${d.id} FOR UPDATE`;
      if (!before) throw refuse("Species not found.");
      if (before.is_sensitive && !d.sensitive && !user.canViewSensitive) {
        throw refuse("Only people who can see sensitive locations can make this species' locations public.", {
          sensitive: "Ask an administrator to change this",
        });
      }
      await tx`
        UPDATE species SET common_name = ${d.commonName}, local_names = ${d.localNames}, category_id = ${d.categoryId ?? null},
               iucn_status = ${d.iucnStatus}, is_endemic = ${d.endemic === "yes" ? true : d.endemic === "no" ? false : null},
               is_sensitive = ${d.sensitive}, description = ${d.description}, habitat = ${d.habitat},
               description_source = ${d.descriptionSource},
               description_license = CASE WHEN ${d.descriptionSource}::text IS NULL THEN NULL ELSE description_license END,
               image_url = ${d.imageUrl}, image_credit = ${d.imageCredit}, image_license = ${d.imageLicense}
         WHERE id = ${d.id}`;
      // Sensitivity and category apply to every record of the species.
      const cascaded = await tx`
        UPDATE observations SET is_sensitive = ${d.sensitive}, category_id = coalesce(${d.categoryId ?? null}, category_id)
         WHERE species_id = ${d.id} AND (is_sensitive IS DISTINCT FROM ${d.sensitive} OR category_id IS DISTINCT FROM coalesce(${d.categoryId ?? null}, category_id))`;
      return { before, updated: cascaded.count };
    });
    if (updated) clearTileCache();
    await audit({
      actor: user, action: "species.updated", entityType: "species", entityId: d.id,
      summary: `Edited species ${before.scientific_name}${before.is_sensitive !== d.sensitive ? (d.sensitive ? " and hid exact locations" : " and showed exact locations") : ""}`,
      details: { recordsUpdated: updated },
    });
    return { ok: true, message: updated ? `Saved. ${updated.toLocaleString()} records were updated to match.` : "Species saved." };
  } catch (err) {
    return unexpected(err, "updateSpecies");
  }
}

export async function refreshSpeciesInfo(id: number): Promise<ActionResult> {
  const user = await requirePermission("species.edit");
  try {
    const filled = await enrichSpeciesById(id);
    if (filled === null) return fail("Species not found.");
    await audit({ actor: user, action: "species.enriched", entityType: "species", entityId: id, summary: `Looked up species #${id} on GBIF and Wikipedia`, details: { filled } });
    return filled.length
      ? { ok: true, message: `Filled in: ${filled.map((f) => f.replace(/_/g, " ")).join(", ")}.` }
      : { ok: true, message: "Nothing new was found. Empty fields stay empty for you to fill in." };
  } catch (err) {
    return unexpected(err, "refreshSpeciesInfo");
  }
}

/** Species whose scientific, common or local names match (typeahead). */
export async function search(q: string, limit: number) {
  if (q.length < 2) return [];
  return sql`
    SELECT id, slug, scientific_name, common_name, iucn_status, observation_count, image_url
      FROM species
     WHERE ${contains(q, "scientific_name", "common_name", "local_names")}
     ORDER BY (lower(coalesce(common_name, '')) = lower(${q}) OR lower(scientific_name) = lower(${q})) DESC,
              observation_count DESC
     LIMIT ${limit}`;
}

/** Data for /(site)/animals. */
export async function directory(sp: Record<string, string | undefined>) {
  const p = readListParams(sp, { sorts: ["records", "name", "threat"] as const, defaultSort: "records", sizes: [24, 48, 96] });
  const category = p.get("category");
  const iucn = p.get("iucn");
  const scope = p.get("scope");

  const where = sql`
    s.observation_count > 0
    ${scope === "all" ? sql`` : sql`AND s.rank IN ('SPECIES', 'SUBSPECIES', 'VARIETY', 'FORM')`}
    ${category && /^\d+$/.test(category) ? sql`AND s.category_id = ${category}` : sql``}
    ${iucn === "threatened" ? sql`AND s.iucn_status IN ('CR', 'EN', 'VU')` : iucn && iucn in IUCN_LABELS ? sql`AND s.iucn_status = ${iucn}` : sql``}
    ${p.q ? sql`AND (${contains(p.q, "s.common_name", "s.scientific_name", "s.local_names", "s.family")})` : sql``}`;
  const order =
    p.sort === "name" ? sql`coalesce(s.common_name, s.scientific_name)` :
    p.sort === "threat" ? sql`array_position(ARRAY['CR','EN','VU','NT','LC','DD','NE']::text[], s.iucn_status) NULLS LAST, s.observation_count DESC` :
    sql`s.observation_count DESC`;

  const [rows, [{ total }], categories] = await Promise.all([
    sql<{ id: number; slug: string; scientific_name: string; common_name: string | null; rank: string; iucn_status: string | null; observation_count: number; image_url: string | null; category: string | null }[]>`
      SELECT s.id, s.slug, s.scientific_name, s.common_name, s.rank, s.iucn_status, s.observation_count, s.image_url, c.name AS category
        FROM species s LEFT JOIN animal_categories c ON c.id = s.category_id
       WHERE ${where}
       ORDER BY ${order}, s.id
       LIMIT ${p.size} OFFSET ${p.offset}`,
    sql<{ total: number }[]>`SELECT count(*)::int AS total FROM species s WHERE ${where}`,
    sql<{ id: number; name: string }[]>`SELECT id, name FROM animal_categories WHERE is_active ORDER BY sort_order`,
  ]);
  return { rows, total, categories };
}

/** Data for /animals/[slug]: the species, records per year, top provinces and how widespread it is. */
export async function bySlug(slug: string) {
  const [s] = await sql<{
    id: number; slug: string; scientific_name: string; common_name: string | null; local_names: string | null; rank: string;
    kingdom: string | null; phylum: string | null; class_name: string | null; order_name: string | null; family: string | null;
    genus: string | null; iucn_status: string | null; is_endemic: boolean | null; is_sensitive: boolean; description: string | null;
    habitat: string | null; description_source: string | null; description_license: string | null; image_url: string | null;
    image_credit: string | null; image_license: string | null; image_source: string | null; observation_count: number;
    first_observed: string | null; last_observed: string | null; category: string | null; gbif_key: string | null;
  }[]>`
    SELECT s.*, s.first_observed::text, s.last_observed::text, s.gbif_key::text, c.name AS category
      FROM species s LEFT JOIN animal_categories c ON c.id = s.category_id WHERE s.slug = ${slug}`;
  if (!s) throw notFound("Species not found");
  const [byYear, byProvince, [{ provinces }]] = await Promise.all([
    sql<{ label: string; value: number }[]>`
      SELECT extract(year FROM observed_on)::int::text AS label, count(*)::int AS value
        FROM observations WHERE species_id = ${s.id} AND status = 'active' AND observed_on IS NOT NULL
       GROUP BY 1 ORDER BY 1`,
    sql<{ label: string; value: number }[]>`
      SELECT p.name AS label, count(*)::int AS value
        FROM observations o JOIN provinces p ON p.code = o.province_code
       WHERE o.species_id = ${s.id} AND o.status = 'active'
       GROUP BY p.name ORDER BY value DESC LIMIT 8`,
    sql<{ provinces: number }[]>`
      SELECT count(DISTINCT province_code)::int AS provinces FROM observations WHERE species_id = ${s.id} AND status = 'active'`,
  ]);
  return { species: s, byYear, byProvince, provinces };
}

/** Data for /admin/species/[id]. */
export async function adminSpecies(id: number) {
  type SpeciesValues = {
    id: number; common_name: string | null; local_names: string | null; category_id: number | null; iucn_status: string | null;
    is_endemic: boolean | null; is_sensitive: boolean; description: string | null; habitat: string | null;
    description_source: string | null; image_url: string | null; image_credit: string | null; image_license: string | null;
  };
  const [s] = await sql<(SpeciesValues & { slug: string; scientific_name: string; rank: string; kingdom: string | null; phylum: string | null; class_name: string | null; order_name: string | null; family: string | null; genus: string | null; gbif_key: string | null; observation_count: number; first_observed: string | null; last_observed: string | null; enriched_at: Date | null; updated_at: Date })[]>`
    SELECT *, gbif_key::text, first_observed::text, last_observed::text FROM species WHERE id = ${id}`;
  if (!s) throw notFound();
  const categories = await sql<{ id: number; name: string }[]>`SELECT id, name FROM animal_categories ORDER BY sort_order`;
  return { s, categories };
}

/** Data for /admin/species. */
export async function adminList(sp: Record<string, string | undefined>) {
  const p = readListParams(sp, { sorts: ["records", "name"] as const, defaultSort: "records", sizes: [50, 100] });
  const category = p.get("category");
  const iucn = p.get("iucn");
  const missing = p.get("missing");
  const sensitive = p.get("sensitive");
  const where = sql`
    TRUE
    ${category === "none" ? sql`AND s.category_id IS NULL` : category ? sql`AND s.category_id = ${category}` : sql``}
    ${iucn === "none" ? sql`AND s.iucn_status IS NULL` : iucn && iucn in IUCN_LABELS ? sql`AND s.iucn_status = ${iucn}` : sql``}
    ${missing === "description" ? sql`AND s.description IS NULL` : missing === "common" ? sql`AND s.common_name IS NULL` : missing === "photo" ? sql`AND s.image_url IS NULL` : sql``}
    ${sensitive === "1" ? sql`AND s.is_sensitive` : sql``}
    ${p.q ? sql`AND (${contains(p.q, "s.scientific_name", "s.common_name", "s.family")})` : sql``}`;
  const order = p.sort === "name" ? sql`s.scientific_name ${p.dir === "asc" ? sql`ASC` : sql`DESC`}` : sql`s.observation_count ${p.dir === "asc" ? sql`ASC` : sql`DESC`}`;

  const [rows, [{ total }], categories] = await Promise.all([
    sql<{ id: number; scientific_name: string; common_name: string | null; rank: string; category: string | null; iucn_status: string | null; is_sensitive: boolean; observation_count: number; has_description: boolean }[]>`
      SELECT s.id, s.scientific_name, s.common_name, s.rank, c.name AS category, s.iucn_status, s.is_sensitive, s.observation_count,
             s.description IS NOT NULL AS has_description
        FROM species s LEFT JOIN animal_categories c ON c.id = s.category_id
       WHERE ${where} ORDER BY ${order}, s.id LIMIT ${p.size} OFFSET ${p.offset}`,
    sql<{ total: number }[]>`SELECT count(*)::int AS total FROM species s WHERE ${where}`,
    sql<{ id: number; name: string }[]>`SELECT id, name FROM animal_categories ORDER BY sort_order`,
  ]);
  return { rows, total, categories };
}
