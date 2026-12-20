import type { Metadata } from "next";
import Link from "next/link";
import { TriangleAlert } from "lucide-react";
import { ExportMenu } from "@/components/data/export-menu";
import { FilterBar, FilterSelect, ListProvider, Pagination, PendingRegion } from "@/components/data/list-controls";
import { SubNav } from "@/components/layout/sub-nav";
import { ApplicationStatusBadge, ListingStatusBadge } from "@/components/shared/status";
import { EmptyState, PageHeader, Stat, StatStrip } from "@/components/ui/layout-bits";
import { Table, TD, TH, THead, TR } from "@/components/ui/table";
import { requirePermission } from "@/services/auth";
import { can } from "@pawmap/shared/permissions";
import { APPLICATION_STATUS_LABELS, LISTING_STATUS_LABELS, PET_TYPES } from "@pawmap/shared/constants";
import { formatDate, formatPeso, formatRelative } from "@pawmap/shared/format";
import { readListParams, type SearchParams } from "@pawmap/shared/list-params";
import { labelOf } from "@/utils";
import { api, qs } from "@/services/api-client";
import { ListingModeration } from "./listing-moderation";

type Overview = {
  k: { published: number; pending_apps: number; stale: number; adopted_30: number; avg_days: number | null };
  shelters: { id: string; name: string }[];
  total: number;
  listings: { id: number; name: string; animal_type: string; shelter: string; status: string; adoption_fee: string; published_at: Date | null; applications: number }[];
  applications: { id: number; reference_code: string; applicant: string; animal: string; shelter: string; status: string; created_at: Date; updated_at: Date; stale: boolean }[];
};

export const metadata: Metadata = { title: "Adoptions" };

export default async function AdminAdoptions({ searchParams }: { searchParams: Promise<SearchParams> }) {
  const user = await requirePermission("adoptions.view");
  const canModerate = can(user, "adoptions.approve");
  const sp = await searchParams;
  const p = readListParams(sp, { sorts: ["created"] as const, defaultSort: "created" });
  const tab = p.get("tab") === "applications" ? "applications" : "listings";
  const { k, shelters, total, listings, applications } = await api<Overview>(`/api/admin/adoptions${qs(sp)}`);

  let body: React.ReactNode;
  if (tab === "listings") {
    const rows = listings;
    body = rows.length === 0 ? <EmptyState title="No listings match" /> : (
      <Table fits="md">
        <THead><tr><TH>Animal</TH><TH>Shelter</TH><TH>Fee</TH><TH>Applications</TH><TH>Published</TH><TH>Status</TH>{canModerate && <TH className="text-right">Actions</TH>}</tr></THead>
        <tbody>
          {rows.map((l) => (
            <TR key={l.id}>
              <TD><Link href={`/adopt/${l.id}`} className="font-medium hover:underline">{l.name}</Link><span className="block text-xs text-muted-foreground">{labelOf(PET_TYPES, l.animal_type)}</span></TD>
              <TD className="text-muted-foreground">{l.shelter}</TD>
              <TD className="tabular">{formatPeso(l.adoption_fee)}</TD>
              <TD label="Applications" className="tabular">{l.applications}</TD>
              <TD label="Published" className="text-muted-foreground">{l.published_at ? formatDate(l.published_at) : "—"}</TD>
              <TD><ListingStatusBadge value={l.status} /></TD>
              {canModerate && <TD className="text-right"><ListingModeration id={l.id} status={l.status} name={l.name} /></TD>}
            </TR>
          ))}
        </tbody>
      </Table>
    );
  } else {
    const rows = applications;
    body = rows.length === 0 ? <EmptyState title="No applications match" /> : (
      <Table fits="md">
        <THead><tr><TH>Application</TH><TH>Applicant</TH><TH>Animal</TH><TH>Shelter</TH><TH>Submitted</TH><TH>Status</TH></tr></THead>
        <tbody>
          {rows.map((a) => {
            const stale = a.stale;
            return (
              <TR key={a.id}>
                <TD className="whitespace-nowrap font-mono text-xs">{a.reference_code}</TD>
                <TD>{a.applicant}</TD>
                <TD label="Animal">{a.animal}</TD>
                <TD className="text-muted-foreground">{a.shelter}</TD>
                <TD className="whitespace-nowrap text-muted-foreground">
                  {formatRelative(a.created_at)}
                  {stale && <span className="mt-0.5 flex items-center gap-1 text-xs text-warning-foreground"><TriangleAlert className="size-3" /> No response in 7+ days</span>}
                </TD>
                <TD><ApplicationStatusBadge value={a.status} /></TD>
              </TR>
            );
          })}
        </tbody>
      </Table>
    );
  }

  return (
    <div className="animate-fade-in">
      <PageHeader
        title="Adoptions"
        description="Listings from every shelter and the applications they receive. Shelters review applications themselves."
        actions={can(user, "adoptions.export") && <ExportMenu dataset="adoptions" />}
        className="mb-4"
      />
      <StatStrip columns={4} className="mb-6">
        <Stat label="Published listings" value={k.published} />
        <Stat label="Applications in progress" value={k.pending_apps} hint={k.stale ? `${k.stale} waiting over a week` : "All recent"} />
        <Stat label="Adoptions, last 30 days" value={k.adopted_30} />
        <Stat label="Average days to adoption" value={k.avg_days ?? "—"} hint="From listing to adoption" />
      </StatStrip>
      <div className="mb-4 border-b border-border">
        <SubNav items={[{ href: "/admin/adoptions", label: "Listings", exact: true }, { href: "/admin/adoptions?tab=applications", label: "Applications", exact: true }]} />
      </div>
      <ListProvider>
        <FilterBar filterKeys={["shelter", "status"]}>
          <FilterSelect name="shelter" label="Shelter" options={shelters.map((s) => ({ value: s.id, label: s.name }))} />
          <FilterSelect name="status" label="Status" options={Object.entries(tab === "listings" ? LISTING_STATUS_LABELS : APPLICATION_STATUS_LABELS).map(([value, label]) => ({ value, label }))} />
        </FilterBar>
        <PendingRegion className="overflow-hidden rounded-xl border border-border bg-surface">
          {body}
          <Pagination page={p.page} pageSize={p.size} total={total} />
        </PendingRegion>
      </ListProvider>
    </div>
  );
}
