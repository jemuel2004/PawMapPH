import type { ListingCard, ActivityItem } from "@pawmap/shared/types";

export type { ListingCard, ActivityItem };
import { sql } from "@/config/database";

export async function getHomeStats() {
  const [row] = await sql<{
    records: number; species: number; rescues_active: number; rescues_resolved_year: number;
    adoptions_year: number; shelters: number; services: number; available: number;
  }[]>`
    SELECT
      (SELECT count(*)::int FROM observations WHERE status = 'active') AS records,
      (SELECT count(*)::int FROM species WHERE observation_count > 0) AS species,
      (SELECT count(*)::int FROM rescue_reports WHERE status IN ('approved', 'assigned', 'accepted', 'in_progress')) AS rescues_active,
      (SELECT count(*)::int FROM rescue_reports WHERE status = 'resolved' AND resolved_at >= date_trunc('year', now())) AS rescues_resolved_year,
      (SELECT count(*)::int FROM adoptions WHERE adopted_on >= date_trunc('year', now())::date) AS adoptions_year,
      -- Same rules as the map's shelter and vet layers: the home page shows these as "on the map".
      (SELECT count(*)::int FROM shelters WHERE geom IS NOT NULL AND verification_status IN ('verified', 'pending')) AS shelters,
      (SELECT count(*)::int FROM vet_services WHERE is_active AND verification_status IN ('verified', 'pending')) AS services,
      (SELECT count(*)::int FROM adoption_listings WHERE status = 'published') AS available`;
  return row;
}


export async function getFeaturedListings(limit = 8) {
  return sql<ListingCard[]>`
    SELECT l.id, a.name, a.animal_type, a.breed, a.sex, a.age_group, l.headline, l.adoption_fee::text,
           s.name AS shelter_name, s.slug AS shelter_slug, c.name AS city_name, l.published_at,
           (SELECT id FROM attachments WHERE entity_type = 'shelter_animal' AND entity_id = a.id::text ORDER BY sort_order LIMIT 1) AS photo_id
      FROM adoption_listings l
      JOIN shelter_animals a ON a.id = l.animal_id
      JOIN shelters s ON s.id = l.shelter_id
      LEFT JOIN cities c ON c.code = s.city_code
     WHERE l.status = 'published' AND s.verification_status = 'verified'
     ORDER BY l.featured DESC, l.published_at DESC
     LIMIT ${limit}`;
}


/** Recent public activity across rescues, lost and found, and adoptions. */
export async function getRecentActivity(limit = 8) {
  return sql<ActivityItem[]>`
    (SELECT 'rescue' AS kind,
            initcap(replace(r.animal_type, '_', ' ')) || ' rescue resolved' AS title,
            r.outcome AS detail, concat_ws(', ', c.name, p.name) AS place, r.resolved_at AS at, NULL AS href
       FROM rescue_reports r
       LEFT JOIN cities c ON c.code = r.city_code
       LEFT JOIN provinces p ON p.code = r.province_code
      WHERE r.status = 'resolved' AND r.resolved_at > now() - interval '45 days'
      ORDER BY r.resolved_at DESC LIMIT ${limit})
    UNION ALL
    (SELECT l.kind,
            CASE WHEN l.kind = 'lost' THEN 'Missing ' ELSE 'Found ' END || l.animal_type || coalesce(': ' || l.pet_name, '') AS title,
            concat_ws(', ', l.breed, l.color) AS detail, concat_ws(', ', c.name, p.name) AS place, l.created_at AS at,
            '/lost-found/' || l.id AS href
       FROM lost_found_reports l
       LEFT JOIN cities c ON c.code = l.city_code
       LEFT JOIN provinces p ON p.code = l.province_code
      WHERE l.status IN ('active', 'reunited') AND l.created_at > now() - interval '45 days'
      ORDER BY l.created_at DESC LIMIT ${limit})
    UNION ALL
    (SELECT 'adoption' AS kind, a.name || ' found a home' AS title, s.name AS detail,
            c.name AS place, ad.adopted_on::timestamptz AS at, NULL AS href
       FROM adoptions ad
       JOIN shelter_animals a ON a.id = ad.animal_id
       JOIN shelters s ON s.id = ad.shelter_id
       LEFT JOIN cities c ON c.code = s.city_code
      WHERE ad.adopted_on > current_date - 60
      ORDER BY ad.adopted_on DESC LIMIT ${limit})
    ORDER BY at DESC
    LIMIT ${limit}`;
}
