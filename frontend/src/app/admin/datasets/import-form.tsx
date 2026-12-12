"use client";

import { useRouter } from "next/navigation";
import { FileUp, X } from "lucide-react";
import { useMemo, useState } from "react";
import { Button } from "@/components/ui/button";
import { Checkbox, Field, Radio, Select } from "@/components/ui/form-controls";
import { ProgressBar } from "@/components/ui/layout-bits";
import { formatBytes, formatNumber } from "@pawmap/shared/format";
import { IMPORT_FIELDS, autoMapColumns, missingRequired, type ColumnMapping, type ImportFieldKey } from "@pawmap/shared/import-fields";
import { toast } from "@/utils/toast";
import { cn } from "@/utils";

/** Minimal CSV reader for the preview (quotes, escaped quotes, CRLF). */
function parseCsvPreview(text: string, maxRows: number) {
  const rows: string[][] = [];
  let row: string[] = [];
  let cell = "";
  let quoted = false;
  for (let i = 0; i < text.length && rows.length <= maxRows; i++) {
    const c = text[i];
    if (quoted) {
      if (c === '"' && text[i + 1] === '"') { cell += '"'; i++; }
      else if (c === '"') quoted = false;
      else cell += c;
    } else if (c === '"') quoted = true;
    else if (c === ",") { row.push(cell); cell = ""; }
    else if (c === "\n" || c === "\r") {
      if (c === "\r" && text[i + 1] === "\n") i++;
      row.push(cell);
      rows.push(row);
      row = [];
      cell = "";
    } else cell += c;
  }
  return rows;
}

type Preview = { headers: string[]; rows: string[][]; estimatedRows: number };

export function ImportForm({ sources, maxMb }: { sources: { id: number; name: string; license: string | null }[]; maxMb: number }) {
  const router = useRouter();
  const [file, setFile] = useState<File | null>(null);
  const [preview, setPreview] = useState<Preview | null>(null);
  const [mapping, setMapping] = useState<ColumnMapping>({});
  const [sourceId, setSourceId] = useState(sources[0] ? String(sources[0].id) : "");
  const [mode, setMode] = useState<"upsert" | "insert">("upsert");
  const [dryRun, setDryRun] = useState(true);
  const [progress, setProgress] = useState<number | null>(null);
  const isCsv = file ? /\.(csv|txt)$/i.test(file.name) : false;
  const missing = useMemo(() => (isCsv ? missingRequired(mapping) : []), [isCsv, mapping]);

  const choose = async (f: File | undefined) => {
    if (!f) return;
    if (!/\.(csv|txt|geojson|json)$/i.test(f.name)) {
      toast.error("Choose a CSV or GeoJSON file.");
      return;
    }
    if (f.size > maxMb * 1024 * 1024) {
      toast.error(`The file is larger than ${maxMb} MB.`, { description: "Split it into smaller files and import them one by one." });
      return;
    }
    setFile(f);
    setPreview(null);
    if (/\.(csv|txt)$/i.test(f.name)) {
      const head = await f.slice(0, 96 * 1024).text();
      const rows = parseCsvPreview(head.replace(/^﻿/, ""), 6);
      if (rows.length < 2) {
        toast.error("This file has no data rows under the header.");
        setFile(null);
        return;
      }
      const lineBytes = head.length / Math.max(1, head.split("\n").length - 1);
      setPreview({ headers: rows[0], rows: rows.slice(1, 6), estimatedRows: Math.round(f.size / lineBytes) });
      setMapping(autoMapColumns(rows[0]));
    } else {
      setMapping({});
    }
  };

  const submit = () => {
    if (!file || !sourceId) return;
    const fd = new FormData();
    fd.append("file", file);
    fd.append("sourceId", sourceId);
    fd.append("mode", mode);
    fd.append("dryRun", String(dryRun));
    if (isCsv) fd.append("mapping", JSON.stringify(mapping));
    const xhr = new XMLHttpRequest();
    xhr.open("POST", "/api/imports");
    xhr.upload.onprogress = (e) => e.lengthComputable && setProgress(e.loaded / e.total);
    xhr.onload = () => {
      setProgress(null);
      let body: { id?: number; error?: string } = {};
      try {
        body = JSON.parse(xhr.responseText);
      } catch {
        // non-JSON error
      }
      if (xhr.status === 200 && body.id) {
        toast.success(dryRun ? "File uploaded. Validation has started." : "File uploaded. Import has started.");
        router.push(`/admin/datasets/imports/${body.id}`);
      } else {
        toast.error(body.error ?? "The upload failed. Please try again.");
      }
    };
    xhr.onerror = () => {
      setProgress(null);
      toast.error("The upload failed. Check your connection and try again.");
    };
    setProgress(0);
    xhr.send(fd);
  };

  const mappedKeys = IMPORT_FIELDS.filter((f) => mapping[f.key]).slice(0, 6);
  const uploading = progress !== null;

  return (
    <div className="space-y-5">
      {!file ? (
        <label
          onDragOver={(e) => e.preventDefault()}
          onDrop={(e) => {
            e.preventDefault();
            choose(e.dataTransfer.files[0]);
          }}
          className="flex cursor-pointer flex-col items-center justify-center rounded-lg border border-dashed border-border-strong px-6 py-10 text-center transition-colors hover:border-primary hover:bg-primary-soft/40"
        >
          <FileUp className="size-7 text-muted-foreground" aria-hidden />
          <span className="mt-2 text-sm font-medium">Drop a CSV or GeoJSON file, or click to choose</span>
          <span className="mt-1 text-xs text-muted-foreground">Up to {maxMb} MB. Needs a scientific name and coordinates for each record.</span>
          <input type="file" accept=".csv,.txt,.geojson,.json" className="sr-only" onChange={(e) => choose(e.target.files?.[0])} />
        </label>
      ) : (
        <div className="flex items-center justify-between gap-3 rounded-lg border border-border bg-surface-muted px-4 py-3">
          <div className="min-w-0">
            <p className="truncate text-sm font-medium">{file.name}</p>
            <p className="text-xs text-muted-foreground">
              {formatBytes(file.size)}{preview ? ` · about ${formatNumber(preview.estimatedRows)} rows · ${preview.headers.length} columns` : ""}
            </p>
          </div>
          <Button variant="ghost" size="icon-sm" onClick={() => { setFile(null); setPreview(null); }} disabled={uploading} aria-label="Remove file">
            <X />
          </Button>
        </div>
      )}

      {file && isCsv && preview && (
        <div>
          <h3 className="text-sm font-semibold">Column mapping</h3>
          <p className="mb-3 text-sm text-muted-foreground">We matched columns by name. Fix anything that&apos;s wrong; unmapped fields are left empty.</p>
          <div className="grid gap-x-4 gap-y-2 sm:grid-cols-2 lg:grid-cols-3">
            {IMPORT_FIELDS.map((f) => (
              <label key={f.key} className="flex items-center gap-2 text-sm">
                <span className={cn("w-40 shrink-0 truncate", f.required && !mapping[f.key] && "text-danger-foreground")}>
                  {f.label}{f.required && <span className="text-danger"> *</span>}
                </span>
                <Select
                  value={mapping[f.key] ?? ""}
                  onChange={(e) => setMapping((m) => ({ ...m, [f.key]: e.target.value || undefined }))}
                  className="min-w-0 flex-1"
                  aria-label={`Column for ${f.label}`}
                >
                  <option value="">Not in file</option>
                  {preview.headers.map((h) => <option key={h} value={h}>{h}</option>)}
                </Select>
              </label>
            ))}
          </div>
          {missing.length > 0 && <p className="mt-2 text-sm text-danger-foreground">Map these required fields: {missing.join(", ")}.</p>}
          {mappedKeys.length > 0 && (
            <div className="mt-4 overflow-x-auto rounded-md border border-border">
              <table className="w-full text-xs">
                <thead className="bg-surface-muted text-left text-muted-foreground">
                  <tr>{mappedKeys.map((f) => <th key={f.key} className="px-3 py-2 font-medium">{f.label}</th>)}</tr>
                </thead>
                <tbody>
                  {preview.rows.map((r, i) => (
                    <tr key={i} className="border-t border-border">
                      {mappedKeys.map((f) => <td key={f.key} className="max-w-48 truncate px-3 py-1.5">{r[preview.headers.indexOf(mapping[f.key as ImportFieldKey]!)] ?? ""}</td>)}
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          )}
        </div>
      )}
      {file && !isCsv && <p className="text-sm text-muted-foreground">GeoJSON point features are read directly; properties are matched to fields by name.</p>}

      <div className="grid gap-4 border-t border-border pt-5 md:grid-cols-2">
        <Field label="Data source" htmlFor="sourceId" hint="Every record keeps a link to its source and license.">
          <Select id="sourceId" value={sourceId} onChange={(e) => setSourceId(e.target.value)}>
            {sources.map((s) => <option key={s.id} value={s.id}>{s.name}{s.license ? ` (${s.license})` : ""}</option>)}
          </Select>
        </Field>
        <fieldset>
          <legend className="mb-1.5 text-sm font-medium">When a record already exists</legend>
          <div className="space-y-1.5">
            <Radio name="mode" checked={mode === "upsert"} onChange={() => setMode("upsert")} label="Update it with the new values" description="Matched by the source record ID." />
            <Radio name="mode" checked={mode === "insert"} onChange={() => setMode("insert")} label="Keep the existing record and skip the row" />
          </div>
        </fieldset>
      </div>
      <Checkbox checked={dryRun} onChange={(e) => setDryRun(e.target.checked)} label="Validate only (dry run)" description="Checks every row and reports problems without saving anything. Recommended for new files." />

      {uploading && <ProgressBar value={progress ?? 0} label="Upload progress" />}
      <div className="flex justify-end">
        <Button onClick={submit} disabled={!file || !sourceId || missing.length > 0} loading={uploading}>
          {uploading ? `Uploading ${Math.round((progress ?? 0) * 100)}%` : dryRun ? "Upload and validate" : "Upload and import"}
        </Button>
      </div>
    </div>
  );
}
