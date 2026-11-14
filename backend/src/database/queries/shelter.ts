import type { ManagedShelter, AnimalRow } from "@pawmap/shared/types";

export type { ManagedShelter, AnimalRow };
import { IN_CARE_STATUSES } from "@pawmap/shared/constants";
import { sql } from "@/config/database";


/** The shelter a manager runs. */
export async function getManagedShelter(shelterId: string) {
  const [s] = await sql<ManagedShelter[]>`
    SELECT s.id, s.slug, s.name, s.org_type, s.verification_status, s.verification_note, s.capacity_total, s.capacity_available,
           s.capacity_updated_at, s.accepts_intake, c.name AS city_name, p.name AS province_name
      FROM shelters s LEFT JOIN cities c ON c.code = s.city_code LEFT JOIN provinces p ON p.code = s.province_code
     WHERE s.id = ${shelterId}`;
  return s;
}

/** Animals counted against capacity. */
export const IN_CARE = IN_CARE_STATUSES;


export function animalPhotoSql() {
  return sql`(SELECT at.id::text FROM attachments at WHERE at.entity_type = 'shelter_animal' AND at.entity_id = a.id::text ORDER BY at.sort_order, at.created_at LIMIT 1)`;
}
