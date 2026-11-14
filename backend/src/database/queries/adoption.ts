import type { ListingDetail } from "@pawmap/shared/types";

export type { ListingDetail };
import { sql } from "@/config/database";


export async function getListing(id: number) {
  const [row] = await sql<ListingDetail[]>`
    SELECT l.id, l.status, l.headline, l.story, l.adoption_fee::text, l.requirements, l.published_at,
           a.id AS animal_id, a.name, a.animal_type, a.breed, a.sex, a.age_group, a.size, a.color, a.weight_kg::text,
           a.condition, a.vaccinated, a.neutered, a.dewormed, a.temperament, a.good_with_kids, a.good_with_dogs,
           a.good_with_cats, a.status AS animal_status, a.intake_date::text,
           s.id AS shelter_id, s.name AS shelter_name, s.slug AS shelter_slug, s.org_type AS shelter_type,
           s.verification_status = 'verified' AS shelter_verified, s.phone AS shelter_phone, s.email AS shelter_email,
           s.operating_hours AS shelter_hours, concat_ws(', ', c.name, p.name) AS shelter_place,
           coalesce((SELECT array_agg(at.id::text ORDER BY at.sort_order) FROM attachments at
                      WHERE at.entity_type = 'shelter_animal' AND at.entity_id = a.id::text), '{}') AS photos
      FROM adoption_listings l
      JOIN shelter_animals a ON a.id = l.animal_id
      JOIN shelters s ON s.id = l.shelter_id
      LEFT JOIN cities c ON c.code = s.city_code
      LEFT JOIN provinces p ON p.code = s.province_code
     WHERE l.id = ${id}`;
  return row ?? null;
}
