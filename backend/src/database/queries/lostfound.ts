import type { LostFoundRow, MatchRow } from "@pawmap/shared/types";

export type { LostFoundRow, MatchRow };
import { sql } from "@/config/database";


export async function getLostFound(id: number) {
  const [row] = await sql<LostFoundRow[]>`
    SELECT l.id, l.reference_code, l.kind, l.reporter_id, u.full_name AS reporter_name, l.pet_name, l.animal_type,
           l.breed, l.color, l.sex, l.size, l.age_group, l.distinguishing_marks, l.has_collar, l.microchipped,
           l.description, l.event_date::text, l.latitude, l.longitude, l.landmark, l.contact_phone, l.show_phone,
           l.current_location, l.status, l.status_reason, c.name AS city_name, p.name AS province_name,
           b.name AS barangay_name, l.created_at, l.resolved_at,
           coalesce((SELECT array_agg(a.id::text ORDER BY a.sort_order) FROM attachments a
                      WHERE a.entity_type = 'lost_found' AND a.entity_id = l.id::text), '{}') AS photos
      FROM lost_found_reports l
      JOIN users u ON u.id = l.reporter_id
      LEFT JOIN cities c ON c.code = l.city_code
      LEFT JOIN provinces p ON p.code = l.province_code
      LEFT JOIN barangays b ON b.code = l.barangay_code
     WHERE l.id = ${id}`;
  return row ?? null;
}


/**
 * Possible matches for a lost (or found) report: the opposite kind, same
 * animal, within 15 km and a sensible date window, ranked by distance, date
 * and how similar the descriptions are (trigram similarity).
 */
export async function findMatches(id: number) {
  return sql<MatchRow[]>`
    WITH me AS (SELECT * FROM lost_found_reports WHERE id = ${id}),
    cand AS (
      SELECT o.*, ST_Distance(o.geom::geography, me.geom::geography) AS dist,
             (o.event_date - me.event_date) AS days,
             similarity(lower(o.color), lower(me.color)) AS color_sim,
             similarity(lower(coalesce(o.breed, '')), lower(coalesce(me.breed, ''))) AS breed_sim,
             similarity(lower(coalesce(o.distinguishing_marks, '')), lower(coalesce(me.distinguishing_marks, ''))) AS marks_sim,
             (o.sex = me.sex AND o.sex <> 'unknown') AS same_sex
        FROM lost_found_reports o, me
       WHERE o.kind <> me.kind
         AND o.animal_type = me.animal_type
         AND o.status IN ('active', 'pending')
         AND o.id <> me.id
         AND NOT (o.sex <> 'unknown' AND me.sex <> 'unknown' AND o.sex <> me.sex)
         AND ST_DWithin(o.geom::geography, me.geom::geography, 15000)
         AND CASE WHEN me.kind = 'lost'
                  THEN o.event_date BETWEEN me.event_date - 3 AND me.event_date + 60
                  ELSE o.event_date BETWEEN me.event_date - 60 AND me.event_date + 3 END
    )
    SELECT cand.id, cand.kind, cand.pet_name, cand.animal_type, cand.breed, cand.color, cand.event_date::text,
           concat_ws(', ', c.name, p.name) AS place, round(cand.dist)::int AS distance_m,
           round((0.35 * (1 - cand.dist / 15000) + 0.15 * (1 - abs(cand.days)::float / 60)
                + 0.2 * cand.color_sim + 0.1 * cand.breed_sim + 0.1 * cand.marks_sim
                + CASE WHEN cand.same_sex THEN 0.1 ELSE 0.03 END)::numeric, 2)::float AS score,
           (SELECT a.id::text FROM attachments a WHERE a.entity_type = 'lost_found' AND a.entity_id = cand.id::text ORDER BY a.sort_order LIMIT 1) AS photo,
           array_remove(ARRAY[
             CASE WHEN cand.dist < 2000 THEN 'Within 2 km' ELSE round((cand.dist / 1000)::numeric, 1)::text || ' km away' END,
             CASE WHEN cand.color_sim > 0.3 THEN 'Similar color' END,
             CASE WHEN cand.breed_sim > 0.3 THEN 'Similar breed' END,
             CASE WHEN cand.marks_sim > 0.2 THEN 'Similar markings' END,
             CASE WHEN cand.same_sex THEN 'Same sex' END
           ], NULL) AS reasons
      FROM cand
      LEFT JOIN cities c ON c.code = cand.city_code
      LEFT JOIN provinces p ON p.code = cand.province_code
     ORDER BY score DESC
     LIMIT 6`;
}
