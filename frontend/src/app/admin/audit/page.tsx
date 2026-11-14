import type { Metadata } from "next";
import Link from "next/link";
import { ChevronRight, Download, ScrollText, X } from "lucide-react";
import { FilterBar, FilterSelect, ListProvider, Pagination, PendingRegion, SearchInput } from "@/components/data/list-controls";
import { Badge } from "@/components/ui/badge";
import { buttonClass } from "@/components/ui/button";
import { EmptyState, PageHeader } from "@/components/ui/layout-bits";
import { requireRole } from "@/services/auth";
import { ROLE_LABELS } from "@pawmap/shared/constants";
import { formatDateTime, formatRelative } from "@pawmap/shared/format";
import { readListParams, type SearchParams } from "@pawmap/shared/list-params";
import { buildQuery, labelOf } from "@/utils";
import { DateRange } from "./date-range";
import { api, qs } from "@/services/api-client";
import { AUDIT_AREAS } from "@pawmap/shared/audit";

type AuditList = {
  rows: { id: number; actor_id: string | null; actor_label: string | null; actor_role: string | null; action: string; entity_type: string | null; entity_id: string | null; summary: string; details: unknown; ip: string | null; user_agent: string | null; created_at: Date }[];
  total: number;
  actorRow: { full_name: string } | undefined;
};

export const metadata: Metadata = { title: "Audit logs" };

/** Where an audit entry's subject can be opened in the admin area. */
function entityHref(type: string | null, id: string | null) {
  if (!type || !id) return null;
  switch (type) {
    case "rescue_report": return `/admin/rescues/${id}`;
    case "observation": return `/admin/records/${id}`;
    case "species": return `/admin/species/${id}`;
    case "user": return `/admin/users/${id}`;
    case "shelter": return `/admin/shelters/${id}`;
    case "vet_service": return `/admin/services/${id}`;
    case "import_job": return `/admin/datasets/imports/${id}`;
    case "lost_found": return `/lost-found/${id}`;
    case "feedback": return `/admin/feedback`;
    case "data_source": return `/admin/datasets/sources`;
    case "announcement": case "notification_event": return `/admin/notifications`;
    default: return null;
  }
}

export default async function AuditPage({ searchParams }: { searchParams: Promise<SearchParams> }) {
  await requireRole("admin");
  const sp = await searchParams;
  const p = readListParams(sp, { sorts: ["created"] as const, defaultSort: "created", sizes: [50, 100, 200] });
  const actor = p.get("actor");
  const { rows, total, actorRow } = await api<AuditList>(`/api/admin/audit${qs(sp)}`);
  const exportQuery = buildQuery({ q: p.q, area: p.get("area"), role: p.get("role"), actor, entity: p.get("entity"), from: p.get("from"), to: p.get("to") });

  return (
    <div className="animate-fade-in">
      <PageHeader
        title="Audit logs"
        description="A permanent record of sign-ins, changes, reviews, imports and exports. Entries can't be edited or deleted."
        actions={
          <>
            <a href={`/api/export/audit${exportQuery}`} className={buttonClass("secondary", "md")}><Download /> CSV</a>
            <a href={`/api/export/audit${buildQuery({ ...Object.fromEntries(new URLSearchParams(exportQuery)), format: "xlsx" })}`} className={buttonClass("secondary", "md")}><Download /> Excel</a>
          </>
        }
      />
      <ListProvider>
        {actorRow && (
          <div className="mb-3 flex items-center gap-2 text-sm">
            <span className="text-muted-foreground">Showing activity by</span>
            <Badge tone="neutral">{actorRow.full_name}</Badge>
            <Link href={`/admin/audit${buildQuery({ ...Object.fromEntries(new URLSearchParams(exportQuery)), actor: null })}`} className="inline-flex items-center gap-1 text-muted-foreground hover:text-foreground" aria-label="Show everyone's activity">
              <X className="size-3.5" /> Everyone
            </Link>
          </div>
        )}
        <FilterBar filterKeys={["q", "area", "role", "from", "to", "entity"]}>
          <SearchInput placeholder="Search summary, person, ID" />
          <FilterSelect name="area" label="Area" options={Object.entries(AUDIT_AREAS).map(([value, label]) => ({ value, label }))} />
          <FilterSelect name="role" label="Role" options={[...Object.entries(ROLE_LABELS).map(([value, label]) => ({ value, label })), { value: "system", label: "System and worker" }]} />
          <DateRange />
        </FilterBar>
        <PendingRegion className="overflow-hidden rounded-xl border border-border bg-surface">
          {rows.length === 0 ? (
            <EmptyState icon={<ScrollText />} title="No matching entries" description="Change the filters or date range." />
          ) : (
            <ul className="divide-y divide-border">
              {rows.map((r) => {
                const href = entityHref(r.entity_type, r.entity_id);
                return (
                  <li key={r.id}>
                    <details className="group">
                      <summary className="flex cursor-pointer list-none items-start gap-3 px-4 py-3 hover:bg-surface-muted/50 sm:px-5 [&::-webkit-details-marker]:hidden">
                        <ChevronRight className="mt-0.5 size-4 shrink-0 text-subtle-foreground transition-transform group-open:rotate-90" aria-hidden />
                        <div className="min-w-0 flex-1">
                          <p className="text-sm">
                            <span className="font-medium">{r.actor_label ?? "System"}</span>
                            {r.actor_role && <span className="text-muted-foreground"> · {labelOf(ROLE_LABELS, r.actor_role)}</span>}
                          </p>
                          <p className="text-sm text-muted-foreground">{r.summary}</p>
                        </div>
                        <div className="shrink-0 text-right">
                          <time dateTime={r.created_at.toISOString()} title={formatDateTime(r.created_at)} className="block text-xs text-subtle-foreground">{formatRelative(r.created_at)}</time>
                          <code className="mt-1 hidden text-2xs text-subtle-foreground sm:block">{r.action}</code>
                        </div>
                      </summary>
                      <div className="border-t border-dashed border-border bg-surface-muted/40 px-4 py-3 pl-11 text-xs sm:px-5 sm:pl-12">
                        <dl className="grid gap-x-6 gap-y-1.5 sm:grid-cols-[8rem_1fr]">
                          <dt className="text-muted-foreground">When</dt><dd>{formatDateTime(r.created_at)}</dd>
                          <dt className="text-muted-foreground">Action</dt><dd><code>{r.action}</code></dd>
                          {r.entity_type && (<><dt className="text-muted-foreground">Subject</dt><dd>{href ? <Link href={href} className="text-primary hover:underline">{r.entity_type} {r.entity_id}</Link> : `${r.entity_type} ${r.entity_id ?? ""}`}</dd></>)}
                          {r.actor_id && (<><dt className="text-muted-foreground">Person</dt><dd><Link href={`/admin/users/${r.actor_id}`} className="text-primary hover:underline">Open account</Link> · <Link href={`/admin/audit?actor=${r.actor_id}`} className="text-primary hover:underline">All their activity</Link></dd></>)}
                          <dt className="text-muted-foreground">IP address</dt><dd>{r.ip ?? "Not recorded"}</dd>
                          {r.user_agent && (<><dt className="text-muted-foreground">Device</dt><dd className="break-all text-muted-foreground">{r.user_agent}</dd></>)}
                          {r.details != null && (
                            <>
                              <dt className="text-muted-foreground">Details</dt>
                              <dd><pre className="max-h-60 overflow-auto whitespace-pre-wrap break-all rounded-md border border-border bg-surface p-2 font-mono text-2xs">{JSON.stringify(r.details, null, 2)}</pre></dd>
                            </>
                          )}
                        </dl>
                      </div>
                    </details>
                  </li>
                );
              })}
            </ul>
          )}
          <Pagination page={p.page} pageSize={p.size} total={total} pageSizes={[50, 100, 200]} />
        </PendingRegion>
      </ListProvider>
    </div>
  );
}
