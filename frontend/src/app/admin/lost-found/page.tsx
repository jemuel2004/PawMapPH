import type { Metadata } from "next";
import Link from "next/link";
import { AnimalPhoto } from "@/components/shared/animal-photo";
import { FilterBar, FilterSelect, FilterTabs, ListProvider, Pagination, PendingRegion } from "@/components/data/list-controls";
import { LostFoundStatusBadge } from "@/components/shared/status";
import { Badge } from "@/components/ui/badge";
import { EmptyState, PageHeader } from "@/components/ui/layout-bits";
import { Table, TD, TH, THead, TR } from "@/components/ui/table";
import { requirePermission } from "@/services/auth";
import { can } from "@pawmap/shared/permissions";
import { LF_KIND_LABELS, PET_TYPES } from "@pawmap/shared/constants";
import { formatDate, formatRelative } from "@pawmap/shared/format";
import { readListParams, type SearchParams } from "@pawmap/shared/list-params";
import { cn, labelOf } from "@/utils";
import { ModerateButtons } from "./moderate";
import { api, qs } from "@/services/api-client";

type LostFoundList = {
  rows: { id: number; reference_code: string; kind: string; pet_name: string | null; animal_type: string; breed: string | null; color: string; status: string; event_date: string; created_at: Date; reporter: string; place: string | null; responses: number; photo: string | null }[];
  total: number;
  counts: { status: string; n: number }[];
};

export const metadata: Metadata = { title: "Lost and found" };

export default async function AdminLostFound({ searchParams }: { searchParams: Promise<SearchParams> }) {
  const canModerate = can(await requirePermission("lostfound.view"), "lostfound.approve");
  const sp = await searchParams;
  const p = readListParams(sp, { sorts: ["created"] as const, defaultSort: "created" });
  const focus = p.get("focus");
  const { rows, total, counts } = await api<LostFoundList>(`/api/admin/lost-found${qs(sp)}`);
  const count = (s: string) => counts.find((c) => c.status === s)?.n ?? 0;

  return (
    <div className="animate-fade-in">
      <PageHeader title="Lost and found" description="Moderate posts before they go public, and close posts that are resolved or abandoned." />
      <ListProvider>
        <FilterTabs
          name="status"
          className="mb-3"
          options={[
            { value: "", label: "All", count: counts.reduce((s, c) => s + c.n, 0) },
            { value: "pending", label: "Awaiting review", count: count("pending") },
            { value: "active", label: "Active", count: count("active") },
            { value: "reunited", label: "Reunited", count: count("reunited") },
            { value: "closed", label: "Closed", count: count("closed") },
            { value: "rejected", label: "Rejected", count: count("rejected") },
          ]}
        />
        <FilterBar search="Code, pet name, color or poster" filterKeys={["kind"]}>
          <FilterSelect name="kind" label="Type" options={[{ value: "lost", label: "Lost" }, { value: "found", label: "Found" }]} />
        </FilterBar>
        <PendingRegion className="overflow-hidden rounded-xl border border-border bg-surface">
          {rows.length === 0 ? (
            <EmptyState title="No posts here" />
          ) : (
            <Table fits="xl">
              <THead><tr><TH>Post</TH><TH>Pet</TH><TH>Area</TH><TH>Posted by</TH><TH>Date</TH><TH>Status</TH>{canModerate && <TH className="text-right">Actions</TH>}</tr></THead>
              <tbody>
                {rows.map((l) => (
                  <TR key={l.id} className={cn(focus === String(l.id) && "bg-warning-soft/40")}>
                    <TD>
                      <div className="flex items-center gap-3">
                        <AnimalPhoto photoId={l.photo} type={l.animal_type} alt="" sizes="sm" className="size-10 shrink-0 rounded" />
                        <div>
                          <Link href={`/lost-found/${l.id}`} className="whitespace-nowrap font-medium hover:underline">{l.reference_code}</Link>
                          <div><Badge tone={l.kind === "lost" ? "serious" : "info"}>{labelOf(LF_KIND_LABELS, l.kind)}</Badge></div>
                        </div>
                      </div>
                    </TD>
                    <TD className="min-w-44">{l.pet_name ?? labelOf(PET_TYPES, l.animal_type)}<span className="block text-xs text-muted-foreground">{[l.breed, l.color].filter(Boolean).join(" · ")}</span></TD>
                    <TD className="max-w-44 truncate text-muted-foreground">{l.place || "—"}</TD>
                    <TD className="text-muted-foreground">{l.reporter}{l.responses > 0 && <span className="block text-xs">{l.responses} {l.responses === 1 ? "response" : "responses"}</span>}</TD>
                    <TD className="whitespace-nowrap text-muted-foreground">{formatDate(l.event_date)}<span className="block text-xs">posted {formatRelative(l.created_at)}</span></TD>
                    <TD><LostFoundStatusBadge value={l.status} /></TD>
                    {canModerate && <TD className="text-right"><ModerateButtons id={l.id} status={l.status} refCode={l.reference_code} /></TD>}
                  </TR>
                ))}
              </tbody>
            </Table>
          )}
          <Pagination page={p.page} pageSize={p.size} total={total} />
        </PendingRegion>
      </ListProvider>
    </div>
  );
}
