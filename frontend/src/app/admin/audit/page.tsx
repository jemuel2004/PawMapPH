import type { Metadata } from "next";
import Link from "next/link";
import { ChevronRight, ScrollText, X } from "lucide-react";
import { ExportMenu } from "@/components/data/export-menu";
import { FilterBar, FilterSelect, ListProvider, Pagination, PendingRegion } from "@/components/data/list-controls";
import { Badge } from "@/components/ui/badge";
import { EmptyState, PageHeader, TextLink } from "@/components/ui/layout-bits";
import { requirePermission } from "@/services/auth";
import { can, type Permission } from "@pawmap/shared/permissions";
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

/** Where the subject of an audit entry opens, and what someone needs to open it. */
const SUBJECTS: Record<string, { needs?: Permission; href: (id: string) => string }> = {
  rescue_report: { needs: "rescues.view", href: (id) => `/admin/rescues/${id}` },
  observation: { needs: "records.view", href: (id) => `/admin/records/${id}` },
  species: { needs: "species.view", href: (id) => `/admin/species/${id}` },
  user: { needs: "users.view", href: (id) => `/admin/users/${id}` },
  shelter: { needs: "shelters.view", href: (id) => `/admin/shelters/${id}` },
  vet_service: { needs: "services.view", href: (id) => `/admin/services/${id}` },
  import_job: { needs: "datasets.view", href: (id) => `/admin/datasets/imports/${id}` },
  data_source: { needs: "datasets.view", href: () => "/admin/datasets/sources" },
  lost_found: { href: (id) => `/lost-found/${id}` },
  feedback: { needs: "feedback.view", href: () => "/admin/feedback" },
  announcement: { needs: "notifications.view", href: () => "/admin/notifications" },
  notification_event: { needs: "notifications.view", href: () => "/admin/notifications" },
};

export default async function AuditPage({ searchParams }: { searchParams: Promise<SearchParams> }) {
  const user = await requirePermission("audit.view");
  const sp = await searchParams;
  const p = readListParams(sp, { sorts: ["created"] as const, defaultSort: "created", sizes: [50, 100, 200] });
  const actor = p.get("actor");
  const { rows, total, actorRow } = await api<AuditList>(`/api/admin/audit${qs(sp)}`);
  const filters = { q: p.q, area: p.get("area"), role: p.get("role"), actor, entity: p.get("entity"), from: p.get("from"), to: p.get("to") };

  return (
    <div className="animate-fade-in">
      <PageHeader
        title="Audit logs"
        description="A permanent record of sign-ins, changes, reviews, imports and exports. Entries can't be edited or deleted."
        actions={can(user, "audit.export") && <ExportMenu dataset="audit" filters={filters} />}
      />
      <ListProvider>
        {actorRow && (
          <div className="mb-3 flex items-center gap-2 text-sm">
            <span className="text-muted-foreground">Showing activity by</span>
            <Badge tone="neutral">{actorRow.full_name}</Badge>
            <Link href={`/admin/audit${buildQuery({ ...filters, actor: null })}`} className="inline-flex items-center gap-1 text-muted-foreground hover:text-foreground" aria-label="Show everyone's activity">
              <X className="size-3.5" /> Everyone
            </Link>
          </div>
        )}
        <FilterBar search="Summary, person, ID" filterKeys={["area", "role", "from", "to", "entity"]}>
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
                const subject = SUBJECTS[r.entity_type ?? ""];
                const href = subject && r.entity_id && (!subject.needs || can(user, subject.needs)) && subject.href(r.entity_id);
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
                        <time dateTime={r.created_at.toISOString()} title={formatDateTime(r.created_at)} className="shrink-0 text-xs text-subtle-foreground">{formatRelative(r.created_at)}</time>
                      </summary>
                      <div className="border-t border-dashed border-border bg-surface-muted/40 px-4 py-3 pl-11 text-xs sm:px-5 sm:pl-12">
                        <dl className="grid gap-x-6 gap-y-1.5 sm:grid-cols-[8rem_1fr]">
                          <dt className="text-muted-foreground">When</dt><dd>{formatDateTime(r.created_at)}</dd>
                          <dt className="text-muted-foreground">Action</dt><dd><code>{r.action}</code></dd>
                          {r.entity_type && (<><dt className="text-muted-foreground">Subject</dt><dd><TextLink href={href}>{r.entity_type.replace(/_/g, " ")} {r.entity_id}</TextLink></dd></>)}
                          {r.actor_id && (<><dt className="text-muted-foreground">Person</dt><dd>{can(user, "users.view") && <><Link href={`/admin/users/${r.actor_id}`} className="text-primary hover:underline">Open account</Link> · </>}<Link href={`/admin/audit?actor=${r.actor_id}`} className="text-primary hover:underline">All their activity</Link></dd></>)}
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
