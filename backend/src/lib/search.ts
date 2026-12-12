import type { PendingQuery, Row } from "postgres";
import { likePattern } from "@pawmap/shared/list-params";
import { sql } from "@/config/database";

/**
 * "One of these columns contains the text typed", whatever the accents: "Las Pinas" finds "Las
 * Piñas". It reads every row it is asked about, so wildlife records use their text indexes instead.
 */
export function contains(text: string, ...columns: string[]) {
  const pattern = likePattern(text);
  return columns.reduce<PendingQuery<Row[]>>((found, column) => sql`${found} OR unaccent(${sql(column)}) ILIKE unaccent(${pattern})`, sql`false`);
}
