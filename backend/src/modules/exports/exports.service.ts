import { PassThrough, type Readable } from "node:stream";
import { stringify } from "csv-stringify";
import ExcelJS from "exceljs";
import { audit } from "@/lib/audit";
import type { SessionUser } from "@/lib/auth";
import { EXPORTS } from "@/lib/exports";
import { getSettings } from "@/lib/settings";
import { HttpError, notFound } from "@/utils/http-error";

/**
 * A dataset as a CSV or Excel stream. Rows come from a database cursor, so
 * even the full 100k+ record table exports without loading into memory.
 * Sensitive species coordinates are generalised unless the user may see exact
 * ones and asks for them; every export is written to the audit log.
 */
export async function exportDataset(dataset: string, params: URLSearchParams, user: SessionUser) {
  const def = EXPORTS[dataset];
  if (!def) throw notFound("Unknown dataset");
  if (!def.allowed(user)) throw new HttpError(403, "You don't have permission to export this data");

  const format = params.get("format") === "xlsx" ? "xlsx" : "csv";
  const precise = params.get("precise") === "1" && user.canViewSensitive;
  const settings = await getSettings();
  const grid = Math.max(0.01, settings["privacy.sensitive_grid_km"] / 111);
  const cursor = def.query(params, user, { precise, grid }).cursor(2000);
  const filename = `pawmap-${dataset}-${new Date().toISOString().slice(0, 10)}.${format}`;

  await audit({
    actor: user,
    action: "data.exported",
    entityType: "export",
    entityId: dataset,
    summary: `Exported ${def.title.toLowerCase()} as ${format.toUpperCase()}${precise ? " with exact sensitive coordinates" : ""}`,
    details: { filters: Object.fromEntries(params), precise },
  });

  let stream: Readable;
  if (format === "csv") {
    const csv = stringify({ header: true, columns: def.columns.map((c) => ({ key: c.key, header: c.header })), bom: true });
    (async () => {
      try {
        for await (const rows of cursor) for (const row of rows) csv.write(row);
        csv.end();
      } catch (err) {
        csv.destroy(err as Error);
      }
    })();
    stream = csv;
  } else {
    const out = new PassThrough();
    const workbook = new ExcelJS.stream.xlsx.WorkbookWriter({ stream: out, useStyles: true });
    const sheet = workbook.addWorksheet(def.title.slice(0, 31), { views: [{ state: "frozen", ySplit: 1 }] });
    sheet.columns = def.columns.map((c) => ({ header: c.header, key: c.key, width: c.width ?? Math.max(10, c.header.length + 2) }));
    sheet.getRow(1).font = { bold: true };
    sheet.getRow(1).commit();
    (async () => {
      try {
        for await (const rows of cursor) for (const row of rows) sheet.addRow(row).commit();
        sheet.commit();
        await workbook.commit();
      } catch (err) {
        out.destroy(err as Error);
      }
    })();
    stream = out;
  }

  return {
    stream,
    filename,
    contentType: format === "csv" ? "text/csv; charset=utf-8" : "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet",
  };
}
