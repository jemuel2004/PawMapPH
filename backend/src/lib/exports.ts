import type { PendingQuery, Row } from "postgres";
import { sql } from "@/config/database";
import type { SessionUser } from "@/lib/auth/session";
import { auditWhere } from "@/lib/audit-filters";
import { observationWhere, readObservationFilters } from "@/lib/map-tiles";
import { likePattern } from "@pawmap/shared/list-params";

type Column = { key: string; header: string; width?: number };
export type ExportDef = {
  title: string;
  columns: Column[];
  allowed: (u: SessionUser) => boolean;
  query: (params: URLSearchParams, user: SessionUser, opts: { precise: boolean; grid: number }) => PendingQuery<Row[]>;
};

const p = (params: URLSearchParams, k: string) => params.get(k)?.trim() || null;
const GROUPS: Record<string, string[]> = {
  pending: ["pending"], approved: ["approved"], open: ["assigned", "accepted", "in_progress"],
  resolved: ["resolved"], closed: ["unable_to_locate", "rejected", "cancelled"],
};

export const EXPORTS: Record<string, ExportDef> = {
  rescues: {
    title: "Rescue reports",
    allowed: (u) => u.role === "admin",
    columns: [
      { key: "reference_code", header: "Reference", width: 14 }, { key: "created_at", header: "Reported at", width: 20 },
      { key: "animal_type", header: "Animal" }, { key: "situation", header: "Situation" }, { key: "urgency", header: "Urgency" },
      { key: "status", header: "Status" }, { key: "outcome", header: "Outcome" }, { key: "region", header: "Region", width: 22 },
      { key: "province", header: "Province", width: 18 }, { key: "city", header: "City/Municipality", width: 18 },
      { key: "barangay", header: "Barangay", width: 18 }, { key: "latitude", header: "Latitude" }, { key: "longitude", header: "Longitude" },
      { key: "rescuer", header: "Rescuer", width: 18 }, { key: "resolved_at", header: "Resolved at", width: 20 },
      { key: "hours_to_resolve", header: "Hours to resolve" },
    ],
    query: (params) => {
      const status = p(params, "status");
      const q = p(params, "q");
      return sql`
        SELECT r.reference_code, to_char(r.created_at, 'YYYY-MM-DD HH24:MI') AS created_at, r.animal_type, r.situation, r.urgency,
               r.status, r.outcome, rg.name AS region, pr.name AS province, c.name AS city, b.name AS barangay,
               r.latitude, r.longitude, u.full_name AS rescuer, to_char(r.resolved_at, 'YYYY-MM-DD HH24:MI') AS resolved_at,
               round((extract(epoch FROM r.resolved_at - r.created_at) / 3600)::numeric, 1) AS hours_to_resolve
          FROM rescue_reports r
          LEFT JOIN regions rg ON rg.code = r.region_code LEFT JOIN provinces pr ON pr.code = r.province_code
          LEFT JOIN cities c ON c.code = r.city_code LEFT JOIN barangays b ON b.code = r.barangay_code
          LEFT JOIN users u ON u.id = r.assigned_rescuer_id
         WHERE TRUE
           ${status && GROUPS[status] ? sql`AND r.status = ANY(${GROUPS[status]})` : sql``}
           ${p(params, "urgency") ? sql`AND r.urgency = ${p(params, "urgency")}` : sql``}
           ${p(params, "animal") ? sql`AND r.animal_type = ${p(params, "animal")}` : sql``}
           ${p(params, "province") ? sql`AND r.province_code = ${p(params, "province")}` : sql``}
           ${p(params, "from") ? sql`AND r.created_at >= ${p(params, "from")}::date` : sql``}
           ${p(params, "to") ? sql`AND r.created_at < ${p(params, "to")}::date + 1` : sql``}
           ${q ? sql`AND (r.reference_code ILIKE ${likePattern(q)} OR r.description ILIKE ${likePattern(q)})` : sql``}
         ORDER BY r.created_at DESC`;
    },
  },
  observations: {
    title: "Animal records",
    allowed: (u) => u.role === "admin",
    columns: [
      { key: "id", header: "Record ID" }, { key: "scientific_name", header: "Scientific name", width: 26 },
      { key: "common_name", header: "Common name", width: 22 }, { key: "category", header: "Category", width: 16 },
      { key: "iucn_status", header: "IUCN" }, { key: "observed_on", header: "Observed on", width: 12 },
      { key: "latitude", header: "Latitude" }, { key: "longitude", header: "Longitude" },
      { key: "coordinates", header: "Coordinates" }, { key: "region", header: "Region", width: 22 },
      { key: "province", header: "Province", width: 18 }, { key: "city", header: "City/Municipality", width: 18 },
      { key: "barangay", header: "Barangay", width: 18 }, { key: "basis_of_record", header: "Basis of record", width: 18 },
      { key: "verification_status", header: "Verification" }, { key: "source", header: "Data source", width: 30 },
      { key: "source_record_id", header: "Source record ID", width: 14 }, { key: "dataset_name", header: "Dataset", width: 30 },
      { key: "license", header: "License" }, { key: "source_url", header: "Source URL", width: 40 },
    ],
    query: (params, _u, opts) => {
      const filters = readObservationFilters(params);
      const q = p(params, "q");
      return sql`
        SELECT o.id::text, o.scientific_name, coalesce(s.common_name, o.common_name) AS common_name, cat.name AS category,
               s.iucn_status, o.observed_on::text,
               CASE WHEN o.is_sensitive AND NOT ${opts.precise} THEN round((o.latitude / ${opts.grid})::numeric) * ${opts.grid} ELSE o.latitude END AS latitude,
               CASE WHEN o.is_sensitive AND NOT ${opts.precise} THEN round((o.longitude / ${opts.grid})::numeric) * ${opts.grid} ELSE o.longitude END AS longitude,
               CASE WHEN o.is_sensitive AND NOT ${opts.precise} THEN 'generalized' ELSE 'exact' END AS coordinates,
               rg.name AS region, pr.name AS province, c.name AS city,
               CASE WHEN o.is_sensitive AND NOT ${opts.precise} THEN NULL ELSE b.name END AS barangay,
               o.basis_of_record, o.verification_status, ds.name AS source, o.source_record_id, o.dataset_name, o.license, o.source_url
          FROM observations o
          LEFT JOIN species s ON s.id = o.species_id
          LEFT JOIN animal_categories cat ON cat.id = o.category_id
          LEFT JOIN data_sources ds ON ds.id = o.source_id
          LEFT JOIN regions rg ON rg.code = o.region_code LEFT JOIN provinces pr ON pr.code = o.province_code
          LEFT JOIN cities c ON c.code = o.city_code LEFT JOIN barangays b ON b.code = o.barangay_code
         WHERE o.status = 'active' ${observationWhere(filters)}
           ${q ? sql`AND (o.scientific_name ILIKE ${likePattern(q)} OR o.locality ILIKE ${likePattern(q)} OR s.common_name ILIKE ${likePattern(q)})` : sql``}
         ORDER BY o.id`;
    },
  },
  species: {
    title: "Species",
    allowed: (u) => u.role === "admin",
    columns: [
      { key: "scientific_name", header: "Scientific name", width: 28 }, { key: "common_name", header: "Common name", width: 24 },
      { key: "local_names", header: "Local names", width: 22 }, { key: "rank", header: "Rank" }, { key: "category", header: "Category", width: 16 },
      { key: "class_name", header: "Class" }, { key: "order_name", header: "Order" }, { key: "family", header: "Family" },
      { key: "iucn_status", header: "IUCN" }, { key: "is_sensitive", header: "Sensitive" },
      { key: "observation_count", header: "Records" }, { key: "first_observed", header: "First record" }, { key: "last_observed", header: "Latest record" },
    ],
    query: () => sql`
      SELECT s.scientific_name, s.common_name, s.local_names, s.rank, c.name AS category, s.class_name, s.order_name, s.family,
             s.iucn_status, s.is_sensitive, s.observation_count, s.first_observed::text, s.last_observed::text
        FROM species s LEFT JOIN animal_categories c ON c.id = s.category_id
       WHERE s.observation_count > 0 ORDER BY s.observation_count DESC`,
  },
  shelters: {
    title: "Shelters",
    allowed: (u) => u.role === "admin",
    columns: [
      { key: "name", header: "Name", width: 32 }, { key: "org_type", header: "Type" }, { key: "verification_status", header: "Verification" },
      { key: "province", header: "Province", width: 18 }, { key: "city", header: "City/Municipality", width: 18 }, { key: "address", header: "Address", width: 34 },
      { key: "phone", header: "Phone" }, { key: "email", header: "Email", width: 24 }, { key: "capacity_total", header: "Capacity" },
      { key: "capacity_available", header: "Available" }, { key: "animals_in_care", header: "Animals in care" }, { key: "source", header: "Source", width: 26 },
    ],
    query: () => sql`
      SELECT s.name, s.org_type, s.verification_status, pr.name AS province, c.name AS city, s.address, s.phone, s.email,
             s.capacity_total, s.capacity_available,
             (SELECT count(*)::int FROM shelter_animals a WHERE a.shelter_id = s.id AND a.status IN ('in_care', 'available', 'reserved')) AS animals_in_care,
             ds.name AS source
        FROM shelters s LEFT JOIN provinces pr ON pr.code = s.province_code LEFT JOIN cities c ON c.code = s.city_code
        LEFT JOIN data_sources ds ON ds.id = s.source_id
       ORDER BY s.name`,
  },
  services: {
    title: "Veterinary services",
    allowed: (u) => u.role === "admin",
    columns: [
      { key: "name", header: "Name", width: 32 }, { key: "service_type", header: "Type", width: 16 }, { key: "verification_status", header: "Verification" },
      { key: "province", header: "Province", width: 18 }, { key: "city", header: "City/Municipality", width: 18 }, { key: "address", header: "Address", width: 34 },
      { key: "phone", header: "Phone" }, { key: "operating_hours", header: "Hours", width: 22 }, { key: "is_24_hours", header: "24 hours" },
      { key: "latitude", header: "Latitude" }, { key: "longitude", header: "Longitude" }, { key: "source", header: "Source", width: 26 },
      { key: "source_record_id", header: "Source ID" },
    ],
    query: () => sql`
      SELECT v.name, v.service_type, v.verification_status, pr.name AS province, c.name AS city, v.address, v.phone, v.operating_hours,
             v.is_24_hours, v.latitude, v.longitude, ds.name AS source, v.source_record_id
        FROM vet_services v LEFT JOIN provinces pr ON pr.code = v.province_code LEFT JOIN cities c ON c.code = v.city_code
        LEFT JOIN data_sources ds ON ds.id = v.source_id
       WHERE v.is_active ORDER BY pr.name NULLS LAST, v.name`,
  },
  adoptions: {
    title: "Adoptions",
    allowed: (u) => u.role === "admin" || (u.role === "shelter_manager" && Boolean(u.shelterId)),
    columns: [
      { key: "adopted_on", header: "Adopted on", width: 12 }, { key: "animal", header: "Animal" }, { key: "animal_type", header: "Type" },
      { key: "breed", header: "Breed" }, { key: "shelter", header: "Shelter", width: 28 }, { key: "adopter", header: "Adopter", width: 22 },
      { key: "fee_paid", header: "Fee paid" }, { key: "followups", header: "Follow-ups" }, { key: "latest_wellbeing", header: "Latest wellbeing" },
    ],
    query: (_params, u) => sql`
      SELECT ad.adopted_on::text, a.name AS animal, a.animal_type, a.breed, s.name AS shelter, ad.adopter_name AS adopter, ad.fee_paid,
             (SELECT count(*)::int FROM adoption_followups f WHERE f.adoption_id = ad.id) AS followups,
             (SELECT f.wellbeing FROM adoption_followups f WHERE f.adoption_id = ad.id ORDER BY f.followup_date DESC LIMIT 1) AS latest_wellbeing
        FROM adoptions ad JOIN shelter_animals a ON a.id = ad.animal_id JOIN shelters s ON s.id = ad.shelter_id
       WHERE ${u.role === "admin" ? sql`TRUE` : sql`ad.shelter_id = ${u.shelterId}`}
       ORDER BY ad.adopted_on DESC`,
  },
  "shelter-animals": {
    title: "Shelter animals",
    allowed: (u) => u.role === "shelter_manager" && Boolean(u.shelterId),
    columns: [
      { key: "code", header: "Code" }, { key: "name", header: "Name" }, { key: "animal_type", header: "Type" }, { key: "breed", header: "Breed" },
      { key: "sex", header: "Sex" }, { key: "age_group", header: "Age" }, { key: "intake_date", header: "Intake date" },
      { key: "intake_type", header: "Intake type" }, { key: "condition", header: "Condition" }, { key: "status", header: "Status" },
      { key: "vaccinated", header: "Vaccinated" }, { key: "neutered", header: "Neutered" },
    ],
    query: (_params, u) => sql`
      SELECT code, name, animal_type, breed, sex, age_group, intake_date::text, intake_type, condition, status, vaccinated, neutered
        FROM shelter_animals WHERE shelter_id = ${u.shelterId} ORDER BY intake_date DESC`,
  },
  users: {
    title: "Users",
    allowed: (u) => u.role === "admin",
    columns: [
      { key: "full_name", header: "Name", width: 24 }, { key: "email", header: "Email", width: 30 }, { key: "role", header: "Role" },
      { key: "status", header: "Status" }, { key: "created_at", header: "Joined" }, { key: "last_login_at", header: "Last sign-in" },
    ],
    query: () => sql`
      SELECT full_name, email, role, status, created_at::date::text AS created_at, to_char(last_login_at, 'YYYY-MM-DD HH24:MI') AS last_login_at
        FROM users ORDER BY created_at DESC`,
  },
  audit: {
    title: "Audit log",
    allowed: (u) => u.role === "admin",
    columns: [
      { key: "created_at", header: "Time", width: 20 }, { key: "actor", header: "Actor", width: 22 }, { key: "actor_role", header: "Role" },
      { key: "action", header: "Action", width: 22 }, { key: "entity", header: "Entity", width: 22 }, { key: "summary", header: "Summary", width: 60 },
      { key: "ip", header: "IP address" },
    ],
    query: (params) => sql`
      SELECT to_char(a.created_at, 'YYYY-MM-DD HH24:MI:SS') AS created_at, a.actor_label AS actor, a.actor_role, a.action,
             concat_ws(':', a.entity_type, a.entity_id) AS entity, a.summary, host(a.ip) AS ip
        FROM audit_logs a
       WHERE TRUE ${auditWhere((k) => p(params, k))}
       ORDER BY a.created_at DESC
       LIMIT 100000`,
  },
};
