import { Readable } from "node:stream";
import { pipeline } from "node:stream/promises";
import { stringify, type ColumnOption } from "csv-stringify";
import type { Row } from "postgres";

/**
 * Text that a spreadsheet would run as a formula (a name such as "=HYPERLINK(…)") gets an
 * apostrophe in front, so it shows as typed. Plain numbers and phone numbers are left alone.
 */
export function plainCell(value: string) {
  return /^[=+\-@\t\r]/.test(value) && !/^[+-][\d\s().-]+$/.test(value) ? `'${value}` : value;
}

async function* each(batches: AsyncIterable<Row[]>) {
  for await (const batch of batches) yield* batch;
}

/** Rows from a database cursor as a CSV stream. They are read only as fast as the download goes. */
export function csvOf(batches: AsyncIterable<Row[]>, columns: readonly (string | ColumnOption)[]) {
  const csv = stringify({ header: true, bom: true, columns: [...columns], cast: { string: plainCell } });
  // A failed query ends the download; a cancelled download ends the query.
  pipeline(Readable.from(each(batches)), csv).catch((err: NodeJS.ErrnoException) => {
    if (err.code !== "ERR_STREAM_PREMATURE_CLOSE") console.error("[csv] export stopped:", err);
  });
  return csv;
}
