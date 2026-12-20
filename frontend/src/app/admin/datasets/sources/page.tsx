import type { Metadata } from "next";
import { ExternalLink } from "lucide-react";
import { Badge } from "@/components/ui/badge";
import { requirePermission } from "@/services/auth";
import { can } from "@pawmap/shared/permissions";
import { SOURCE_TYPE_LABELS } from "@pawmap/shared/constants";
import { formatDate, formatNumber } from "@pawmap/shared/format";
import { labelOf } from "@/utils";
import { DeleteSourceButton, SourceDialog, type SourceValues } from "./source-dialog";
import { api } from "@/services/api-client";

type Sources = {
  sources: (SourceValues & { retrieved_at: Date | null; records: number; listings: number; imports: number; last_import: Date | null; licenses: { license: string; n: number }[] | null })[];
};

export const metadata: Metadata = { title: "Data sources" };

export default async function SourcesPage() {
  const canManage = can(await requirePermission("datasets.view"), "datasets.manage");
  const { sources } = await api<Sources>("/api/admin/sources");

  return (
    <div>
      <div className="mb-4 flex items-center justify-between gap-3">
        <p className="text-sm text-muted-foreground">Every record and listing keeps a link to its source, original ID and license.</p>
        {canManage && <SourceDialog />}
      </div>
      <ul className="space-y-3">
        {sources.map((s) => (
          <li key={s.id} className="rounded-xl border border-border bg-surface p-5">
            <div className="flex flex-wrap items-start justify-between gap-3">
              <div className="min-w-0">
                <div className="flex flex-wrap items-center gap-2">
                  <h2 className="font-semibold">{s.name}</h2>
                  <Badge>{labelOf(SOURCE_TYPE_LABELS, s.source_type)}</Badge>
                  {!s.is_active && <Badge tone="warning">Inactive</Badge>}
                </div>
                {s.publisher && <p className="mt-0.5 text-sm text-muted-foreground">{s.publisher}</p>}
              </div>
              {canManage && (
                <div className="flex gap-1">
                  <SourceDialog source={s} />
                  {s.records + s.listings + s.imports === 0 && <DeleteSourceButton id={s.id} name={s.name} />}
                </div>
              )}
            </div>
            {s.description && <p className="mt-2 max-w-3xl text-sm">{s.description}</p>}
            <dl className="mt-3 grid gap-x-6 gap-y-2 text-sm sm:grid-cols-2 lg:grid-cols-4">
              <div><dt className="text-xs text-muted-foreground">Records</dt><dd className="tabular">{formatNumber(s.records + s.listings)}</dd></div>
              <div><dt className="text-xs text-muted-foreground">Imports</dt><dd>{s.imports}{s.last_import ? ` · last ${formatDate(s.last_import)}` : ""}</dd></div>
              <div><dt className="text-xs text-muted-foreground">Retrieved</dt><dd>{s.retrieved_at ? formatDate(s.retrieved_at) : "—"}</dd></div>
              <div>
                <dt className="text-xs text-muted-foreground">License</dt>
                <dd>{s.license_url ? <a href={s.license_url} target="_blank" rel="noreferrer" className="text-primary hover:underline">{s.license ?? "View"}</a> : s.license ?? "—"}</dd>
              </div>
            </dl>
            {s.licenses && s.licenses.length > 1 && (
              <p className="mt-2 text-xs text-muted-foreground">
                Per-record licenses: {s.licenses.map((l) => `${l.license} (${formatNumber(l.n)})`).join(", ")}
              </p>
            )}
            {s.citation && <p className="mt-2 text-xs text-muted-foreground">Cite as: {s.citation}</p>}
            {s.url && <a href={s.url} target="_blank" rel="noreferrer" className="tap mt-2 inline-flex items-center gap-1 text-sm text-primary hover:underline">Visit source <ExternalLink className="size-3.5" /></a>}
          </li>
        ))}
      </ul>
    </div>
  );
}
