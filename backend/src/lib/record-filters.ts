import type { PendingQuery, Row } from "postgres";
import { likePattern } from "@pawmap/shared/list-params";
import { sql } from "@/config/database";
import { contains } from "@/lib/search";

export type ObservationFilters = {
  category: number | null;
  species: number | null;
  iucn: string | null; // a code, or "threatened"
  region: string | null;
  province: string | null;
  city: string | null;
  fromYear: number | null;
  toYear: number | null;
  verification: string | null;
  source: number | null;
};

const IUCN = new Set(["EX", "EW", "CR", "EN", "VU", "NT", "LC", "DD", "NE"]);
const int = (v: string | null) => (v && /^\d{1,9}$/.test(v) ? Number(v) : null);
const year = (v: string | null) => (v && /^\d{4}$/.test(v) && Number(v) > 0 ? Number(v) : null);
const code = (v: string | null) => (v && /^\d{9,10}$/.test(v) ? v.padStart(10, "0") : null);

export function readObservationFilters(params: URLSearchParams): ObservationFilters {
  const iucn = params.get("iucn");
  const verification = params.get("verification");
  return {
    category: int(params.get("category")),
    species: int(params.get("species")),
    iucn: iucn === "threatened" || (iucn && IUCN.has(iucn)) ? iucn : null,
    region: code(params.get("region")),
    province: code(params.get("province")),
    city: code(params.get("city")),
    fromYear: year(params.get("from")),
    toYear: year(params.get("to")),
    verification: verification && ["unverified", "verified", "flagged", "rejected"].includes(verification) ? verification : null,
    source: int(params.get("source")),
  };
}

/** Records whose exact place this viewer may know. Filtering the others by place would give it away. */
const placeKnown = (exact: boolean) => sql`(${exact} OR NOT o.is_sensitive)`;

/**
 * SQL fragments for the filters, applied to an `observations o` alias. `exact` tells whether the
 * viewer may see where sensitive species are; for others the city filter leaves those records out.
 */
export function observationWhere(f: ObservationFilters, exact: boolean): PendingQuery<Row[]>[] {
  return [
    f.category ? sql`AND o.category_id = ${f.category}` : sql``,
    f.species ? sql`AND o.species_id = ${f.species}` : sql``,
    f.iucn === "threatened"
      ? sql`AND o.species_id IN (SELECT id FROM species WHERE iucn_status IN ('CR', 'EN', 'VU'))`
      : f.iucn
        ? sql`AND o.species_id IN (SELECT id FROM species WHERE iucn_status = ${f.iucn})`
        : sql``,
    f.region ? sql`AND o.region_code = ${f.region}` : sql``,
    f.province ? sql`AND o.province_code = ${f.province}` : sql``,
    f.city ? sql`AND o.city_code = ${f.city} AND ${placeKnown(exact)}` : sql``,
    f.fromYear ? sql`AND o.observed_on >= make_date(${f.fromYear}, 1, 1)` : sql``,
    f.toYear ? sql`AND o.observed_on < make_date(${f.toYear + 1}, 1, 1)` : sql``,
    f.verification ? sql`AND o.verification_status = ${f.verification}` : sql`AND o.verification_status <> 'rejected'`,
    f.source ? sql`AND o.source_id = ${f.source}` : sql``,
  ];
}

/**
 * The record list's filters and search, shared with its download. A number finds that record.
 * Text is looked up in the indexes of the four columns, which only works while each of them can
 * use one: an IN (SELECT …) here would read every record instead.
 */
export function recordListWhere(params: URLSearchParams, exact: boolean) {
  const q = params.get("q")?.trim();
  const pattern = q ? likePattern(q) : "";
  return sql`
    o.status = 'active' ${observationWhere(readObservationFilters(params), exact)}
    ${params.get("sensitive") === "1" ? sql`AND o.is_sensitive` : sql``}
    ${!q ? sql`` : /^\d{1,18}$/.test(q) ? sql`AND (o.id = ${q} OR o.source_record_id = ${q})` : sql`
      AND (o.scientific_name ILIKE ${pattern} OR o.common_name ILIKE ${pattern}
           OR o.species_id = ANY (ARRAY(SELECT id FROM species WHERE ${contains(q, "common_name")}))
           OR (o.locality ILIKE ${pattern} AND ${placeKnown(exact)}))`}`;
}
