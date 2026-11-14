import { sql } from "@/config/database";
import type { SessionUser } from "@/lib/auth";
import { LF_KIND_LABELS, PET_TYPES, RESCUE_ANIMAL_TYPES, RESCUE_STATUS_LABELS, ROLE_LABELS } from "@pawmap/shared/constants";
import { likePattern } from "@pawmap/shared/list-params";
import type { SearchGroup } from "@pawmap/shared/types";

const PER_GROUP = 5;
const label = (map: Record<string, string>, key: string) => map[key] ?? key;

/**
 * Quick search for the search palette: a few best matches from each kind of
 * record the asker may open. Everyone gets the public records; signed-in
 * people also get their own reports, and each role its own work.
 */
export async function quickSearch(q: string, user: SessionUser | null): Promise<{ groups: SearchGroup[] }> {
  if (q.length < 2) return { groups: [] };
  const pattern = likePattern(q);
  const groups: Promise<SearchGroup>[] = [];

  groups.push(
    sql<{ slug: string; scientific_name: string; common_name: string | null; observation_count: number }[]>`
      SELECT slug, scientific_name, common_name, observation_count
        FROM species
       WHERE observation_count > 0
         AND (scientific_name ILIKE ${pattern} OR common_name ILIKE ${pattern} OR local_names ILIKE ${pattern})
       ORDER BY (lower(coalesce(common_name, '')) = lower(${q}) OR lower(scientific_name) = lower(${q})) DESC, observation_count DESC
       LIMIT ${PER_GROUP}`.then((rows) => ({
      label: "Animals",
      items: rows.map((r) => ({
        title: r.common_name ?? r.scientific_name,
        subtitle: `${r.common_name ? `${r.scientific_name} · ` : ""}${r.observation_count.toLocaleString("en-PH")} records`,
        href: `/animals/${r.slug}`,
      })),
    })),
    sql<{ kind: "vet" | "shelter"; slug: string; name: string; place: string | null }[]>`
      (SELECT 'vet' AS kind, v.slug, v.name, concat_ws(', ', c.name, p.name) AS place
         FROM vet_services v LEFT JOIN cities c ON c.code = v.city_code LEFT JOIN provinces p ON p.code = v.province_code
        WHERE v.is_active AND v.verification_status IN ('verified', 'pending') AND v.name ILIKE ${pattern}
        ORDER BY v.name LIMIT ${PER_GROUP})
      UNION ALL
      (SELECT 'shelter' AS kind, s.slug, s.name, concat_ws(', ', c.name, p.name) AS place
         FROM shelters s LEFT JOIN cities c ON c.code = s.city_code LEFT JOIN provinces p ON p.code = s.province_code
        WHERE s.verification_status IN ('verified', 'pending') AND s.name ILIKE ${pattern}
        ORDER BY s.name LIMIT ${PER_GROUP})`.then((rows) => ({
      label: "Vets and shelters",
      items: rows.slice(0, PER_GROUP).map((r) => ({
        title: r.name,
        subtitle: [r.kind === "vet" ? "Veterinary service" : "Shelter", r.place].filter(Boolean).join(" · "),
        href: r.kind === "vet" ? `/services/vets/${r.slug}` : `/services/shelters/${r.slug}`,
      })),
    })),
    sql<{ id: number; name: string; breed: string | null; shelter: string }[]>`
      SELECT l.id, a.name, a.breed, s.name AS shelter
        FROM adoption_listings l
        JOIN shelter_animals a ON a.id = l.animal_id
        JOIN shelters s ON s.id = l.shelter_id
       WHERE l.status = 'published' AND s.verification_status = 'verified' AND (a.name ILIKE ${pattern} OR a.breed ILIKE ${pattern})
       ORDER BY l.published_at DESC LIMIT ${PER_GROUP}`.then((rows) => ({
      label: "Pets for adoption",
      items: rows.map((r) => ({ title: r.name, subtitle: [r.breed, r.shelter].filter(Boolean).join(" · "), href: `/adopt/${r.id}` })),
    })),
    sql<{ id: number; kind: string; pet_name: string | null; animal_type: string; breed: string | null; reference_code: string }[]>`
      SELECT id, kind, pet_name, animal_type, breed, reference_code
        FROM lost_found_reports
       WHERE status = 'active' AND (pet_name ILIKE ${pattern} OR breed ILIKE ${pattern} OR reference_code ILIKE ${pattern})
       ORDER BY created_at DESC LIMIT ${PER_GROUP}`.then((rows) => ({
      label: "Lost and found",
      items: rows.map((r) => ({
        title: r.pet_name ?? `${label(LF_KIND_LABELS, r.kind)} ${label(PET_TYPES, r.animal_type).toLowerCase()}`,
        subtitle: [label(LF_KIND_LABELS, r.kind), r.breed, r.reference_code].filter(Boolean).join(" · "),
        href: `/lost-found/${r.id}`,
      })),
    })),
  );

  if (user) {
    groups.push(
      sql<{ id: number; reference_code: string; animal_type: string; status: string }[]>`
        SELECT id, reference_code, animal_type, status FROM rescue_reports
         WHERE reporter_id = ${user.id} AND (reference_code ILIKE ${pattern} OR description ILIKE ${pattern})
         ORDER BY created_at DESC LIMIT ${PER_GROUP}`.then((rows) => ({
        label: "My rescue reports",
        items: rows.map((r) => ({
          title: `${r.reference_code} · ${label(RESCUE_ANIMAL_TYPES, r.animal_type)}`,
          subtitle: label(RESCUE_STATUS_LABELS, r.status),
          href: `/account/reports/${r.id}`,
        })),
      })),
    );
  }

  if (user?.role === "admin") {
    groups.push(
      sql<{ id: number; reference_code: string; animal_type: string; status: string; place: string | null }[]>`
        SELECT r.id, r.reference_code, r.animal_type, r.status, concat_ws(', ', c.name, p.name) AS place
          FROM rescue_reports r LEFT JOIN cities c ON c.code = r.city_code LEFT JOIN provinces p ON p.code = r.province_code
         WHERE r.reference_code ILIKE ${pattern} OR r.description ILIKE ${pattern} OR r.contact_name ILIKE ${pattern}
         ORDER BY r.created_at DESC LIMIT ${PER_GROUP}`.then((rows) => ({
        label: "Rescue reports",
        items: rows.map((r) => ({
          title: `${r.reference_code} · ${label(RESCUE_ANIMAL_TYPES, r.animal_type)}`,
          subtitle: [label(RESCUE_STATUS_LABELS, r.status), r.place].filter(Boolean).join(" · "),
          href: `/admin/rescues/${r.id}`,
        })),
      })),
      sql<{ id: string; full_name: string; email: string; role: string }[]>`
        SELECT id, full_name, email, role FROM users
         WHERE full_name ILIKE ${pattern} OR email ILIKE ${pattern}
         ORDER BY full_name LIMIT ${PER_GROUP}`.then((rows) => ({
        label: "Users",
        items: rows.map((r) => ({ title: r.full_name, subtitle: `${label(ROLE_LABELS, r.role)} · ${r.email}`, href: `/admin/users/${r.id}` })),
      })),
    );
    // A bare number is taken as an animal record ID.
    if (/^\d{1,12}$/.test(q)) {
      groups.push(
        sql<{ id: string; scientific_name: string; observed_on: string | null }[]>`
          SELECT id::text, scientific_name, observed_on::text FROM observations WHERE id = ${q}`.then((rows) => ({
          label: "Animal records",
          items: rows.map((r) => ({ title: `Record #${r.id}`, subtitle: [r.scientific_name, r.observed_on].filter(Boolean).join(" · "), href: `/admin/records/${r.id}` })),
        })),
      );
    }
  }

  if (user?.role === "rescuer") {
    groups.push(
      sql<{ id: number; reference_code: string; animal_type: string; status: string }[]>`
        SELECT id, reference_code, animal_type, status FROM rescue_reports
         WHERE assigned_rescuer_id = ${user.id} AND (reference_code ILIKE ${pattern} OR description ILIKE ${pattern})
         ORDER BY created_at DESC LIMIT ${PER_GROUP}`.then((rows) => ({
        label: "My cases",
        items: rows.map((r) => ({
          title: `${r.reference_code} · ${label(RESCUE_ANIMAL_TYPES, r.animal_type)}`,
          subtitle: label(RESCUE_STATUS_LABELS, r.status),
          href: `/rescuer/cases/${r.id}`,
        })),
      })),
    );
  }

  if (user?.role === "shelter_manager" && user.shelterId) {
    groups.push(
      sql<{ id: number; name: string; animal_type: string; breed: string | null }[]>`
        SELECT id, name, animal_type, breed FROM shelter_animals
         WHERE shelter_id = ${user.shelterId} AND (name ILIKE ${pattern} OR breed ILIKE ${pattern})
         ORDER BY name LIMIT ${PER_GROUP}`.then((rows) => ({
        label: "Our animals",
        items: rows.map((r) => ({ title: r.name, subtitle: [label(PET_TYPES, r.animal_type), r.breed].filter(Boolean).join(" · "), href: `/shelter/animals/${r.id}` })),
      })),
    );
  }

  return { groups: (await Promise.all(groups)).filter((g) => g.items.length > 0) };
}
