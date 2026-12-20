import type { Metadata } from "next";
import Link from "next/link";
import { BadgeCheck } from "lucide-react";
import { setServiceVerification } from "@/actions/directory";
import { setRecordVerification } from "@/actions/records";
import { BulkBar, BulkSelectAll, RowCheckbox } from "@/components/data/bulk";
import { FilterBar, FilterSelect, ListProvider, Pagination, PendingRegion } from "@/components/data/list-controls";
import { UrgencyBadge } from "@/components/shared/status";
import { EmptyState, PageHeader } from "@/components/ui/layout-bits";
import { SubNav } from "@/components/layout/sub-nav";
import { Table, TD, TH, THead, TR } from "@/components/ui/table";
import { requirePermission } from "@/services/auth";
import { VERIFICATION_PERMISSIONS, type VERIFICATION_QUEUES } from "@pawmap/shared/permissions";
import { LF_KIND_LABELS, ORG_TYPE_LABELS, PET_TYPES, RESCUE_ANIMAL_TYPES, SERVICE_TYPE_LABELS } from "@pawmap/shared/constants";
import { formatDate, formatRelative } from "@pawmap/shared/format";
import { readListParams, type SearchParams } from "@pawmap/shared/list-params";
import { api, qs } from "@/services/api-client";
import { labelOf } from "@/utils";
import { ShelterVerifyButtons } from "./shelter-buttons";

type Tab = keyof typeof VERIFICATION_QUEUES;
type Queue = {
  tab: Tab;
  /** How many wait in each queue; null for the queues this person doesn't settle. */
  c: Record<Tab, number | null>;
  total?: number;
  provinces?: { code: string; name: string }[];
  shelters?: { id: string; name: string; org_type: string; place: string | null; created_at: Date; source: string | null; phone: string | null; managers: string | null }[];
  services?: { id: number; name: string; service_type: string; place: string | null; phone: string | null; hours: string | null; source_url: string | null }[];
  records?: { id: string; scientific_name: string; common_name: string | null; observed_on: string | null; place: string | null; note: string | null; verification_status: string }[];
  lostfound?: { id: number; reference_code: string; kind: string; pet_name: string | null; animal_type: string; color: string; status: string; created_at: Date; reporter: string }[];
  rescues?: { id: number; reference_code: string; animal_type: string; urgency: string; status: string; place: string | null; created_at: Date }[];
};

export const metadata: Metadata = { title: "Verification" };

const TABS: { key: Tab; label: string }[] = [
  { key: "rescues", label: "Rescue reports" },
  { key: "shelters", label: "Shelters" },
  { key: "services", label: "Veterinary listings" },
  { key: "records", label: "Flagged records" },
  { key: "lostfound", label: "Lost and found" },
];

export default async function VerificationPage({ searchParams }: { searchParams: Promise<SearchParams> }) {
  await requirePermission(...VERIFICATION_PERMISSIONS);
  const sp = await searchParams;
  const p = readListParams(sp, { sorts: ["created"] as const, defaultSort: "created", sizes: [50, 100] });
  const { tab, c, ...q } = await api<Queue>(`/api/admin/verification${qs(sp)}`);
  const tabs = TABS.filter((t) => c[t.key] !== null);

  let body: React.ReactNode;
  if (tab === "shelters") {
    const rows = q.shelters ?? [];
    body = rows.length === 0 ? <EmptyState icon={<BadgeCheck />} title="No shelters waiting" /> : (
      <Table fits="lg">
        <THead><tr><TH>Shelter</TH><TH>Location</TH><TH>Managers</TH><TH>Source</TH><TH>Registered</TH><TH className="text-right">Decision</TH></tr></THead>
        <tbody>
          {rows.map((s) => (
            <TR key={s.id}>
              <TD><Link href={`/admin/shelters/${s.id}`} className="font-medium hover:underline">{s.name}</Link><span className="block text-xs text-muted-foreground">{labelOf(ORG_TYPE_LABELS, s.org_type)}{s.phone ? ` · ${s.phone}` : ""}</span></TD>
              <TD className="text-muted-foreground">{s.place || "—"}</TD>
              <TD label="Managers" className="text-muted-foreground">{s.managers ?? "—"}</TD>
              <TD className="text-muted-foreground">{s.source ?? "Registered on AniMap"}</TD>
              <TD label="Registered" className="whitespace-nowrap text-muted-foreground">{formatRelative(s.created_at)}</TD>
              <TD className="text-right"><ShelterVerifyButtons id={s.id} name={s.name} /></TD>
            </TR>
          ))}
        </tbody>
      </Table>
    );
  } else if (tab === "services") {
    const rows = q.services ?? [];
    const total = q.total ?? 0;
    const provinces = q.provinces ?? [];
    body = (
      <ListProvider>
        <div className="border-b border-border p-3">
          <FilterBar search="Name or address" filterKeys={["province"]} className="mb-0">
            <FilterSelect name="province" label="Province" options={provinces.map((x) => ({ value: x.code, label: x.name }))} />
          </FilterBar>
        </div>
        <PendingRegion>
          {rows.length === 0 ? <EmptyState icon={<BadgeCheck />} title="No listings waiting" /> : (
            <Table fits="lg">
              <THead><tr><TH className="w-10"><BulkSelectAll formId="bulk-services" /></TH><TH>Listing</TH><TH>Location</TH><TH>Phone</TH><TH>Hours</TH><TH>Source</TH></tr></THead>
              <tbody>
                {rows.map((v) => (
                  <TR key={v.id}>
                    <TD><RowCheckbox formId="bulk-services" value={String(v.id)} label={`Select ${v.name}`} /></TD>
                    <TD data-names-row><Link href={`/admin/services/${v.id}`} className="font-medium hover:underline">{v.name}</Link><span className="block text-xs text-muted-foreground">{labelOf(SERVICE_TYPE_LABELS, v.service_type)}</span></TD>
                    <TD className="text-muted-foreground">{v.place || "—"}</TD>
                    <TD className="whitespace-nowrap text-muted-foreground">{v.phone ?? "—"}</TD>
                    <TD className="max-w-48 truncate text-muted-foreground">{v.hours ?? "—"}</TD>
                    <TD>{v.source_url ? <a className="text-primary hover:underline" href={v.source_url} target="_blank" rel="noreferrer">OpenStreetMap</a> : "—"}</TD>
                  </TR>
                ))}
              </tbody>
            </Table>
          )}
          <Pagination page={p.page} pageSize={p.size} total={total} pageSizes={[50, 100]} />
        </PendingRegion>
        <BulkBar formId="bulk-services" noun="listing" action={setServiceVerification} options={[{ value: "verified", label: "Mark verified" }, { value: "rejected", label: "Reject" }]} />
      </ListProvider>
    );
  } else if (tab === "records") {
    const rows = q.records ?? [];
    const total = q.total ?? 0;
    body = (
      <ListProvider>
        {rows.length === 0 ? (
          <EmptyState icon={<BadgeCheck />} title="No flagged records" description="Records flagged from the map or the records table appear here for a second look." />
        ) : (
          <Table>
            <THead><tr><TH className="w-10"><BulkSelectAll formId="bulk-flagged" /></TH><TH>Record</TH><TH>Observed</TH><TH>Location</TH><TH>Why flagged</TH></tr></THead>
            <tbody>
              {rows.map((r) => (
                <TR key={r.id}>
                  <TD><RowCheckbox formId="bulk-flagged" value={r.id} label={`Select record ${r.id}`} /></TD>
                  <TD data-names-row><Link href={`/admin/records/${r.id}`} className="font-medium hover:underline">#{r.id} {r.common_name ?? r.scientific_name}</Link></TD>
                  <TD label="Observed" className="whitespace-nowrap text-muted-foreground">{r.observed_on ? formatDate(r.observed_on) : "—"}</TD>
                  <TD className="text-muted-foreground">{r.place || "—"}</TD>
                  <TD className="max-w-72 truncate">{r.note ?? "—"}</TD>
                </TR>
              ))}
            </tbody>
          </Table>
        )}
        <Pagination page={p.page} pageSize={p.size} total={total} pageSizes={[50, 100]} />
        <BulkBar formId="bulk-flagged" noun="record" action={setRecordVerification} options={[{ value: "verified", label: "Mark verified" }, { value: "rejected", label: "Reject (hide)" }]} />
      </ListProvider>
    );
  } else if (tab === "lostfound") {
    const rows = q.lostfound ?? [];
    body = rows.length === 0 ? <EmptyState icon={<BadgeCheck />} title="No posts waiting" /> : (
      <Table>
        <THead><tr><TH>Post</TH><TH>Pet</TH><TH>Posted by</TH><TH>Posted</TH></tr></THead>
        <tbody>
          {rows.map((l) => (
            <TR key={l.id}>
              <TD><Link href={`/admin/lost-found?status=pending&focus=${l.id}`} className="whitespace-nowrap font-medium hover:underline">{l.reference_code}</Link> <span className="text-xs text-muted-foreground">{labelOf(LF_KIND_LABELS, l.kind)}</span></TD>
              <TD>{l.pet_name ?? labelOf(PET_TYPES, l.animal_type)} · <span className="text-muted-foreground">{l.color}</span></TD>
              <TD label="By" className="text-muted-foreground">{l.reporter}</TD>
              <TD label="Posted" className="whitespace-nowrap text-muted-foreground">{formatRelative(l.created_at)}</TD>
            </TR>
          ))}
        </tbody>
      </Table>
    );
  } else {
    const rows = q.rescues ?? [];
    body = rows.length === 0 ? <EmptyState icon={<BadgeCheck />} title="No reports waiting for review" /> : (
      <Table>
        <THead><tr><TH>Report</TH><TH>Urgency</TH><TH>Location</TH><TH>Submitted</TH></tr></THead>
        <tbody>
          {rows.map((r) => (
            <TR key={r.id}>
              <TD><Link href={`/admin/rescues/${r.id}`} className="whitespace-nowrap font-medium hover:underline">{r.reference_code}</Link> <span className="text-xs text-muted-foreground">{labelOf(RESCUE_ANIMAL_TYPES, r.animal_type)}</span></TD>
              <TD><UrgencyBadge value={r.urgency} /></TD>
              <TD className="text-muted-foreground">{r.place || "—"}</TD>
              <TD label="Submitted" className="whitespace-nowrap text-muted-foreground">{formatRelative(r.created_at)}</TD>
            </TR>
          ))}
        </tbody>
      </Table>
    );
  }

  return (
    <div className="animate-fade-in">
      <PageHeader title="Data verification" description="Everything submitted or imported that still needs a person to confirm it." className="mb-4" />
      {tabs.length > 1 && (
        <div className="mb-4 border-b border-border">
          <SubNav items={tabs.map((t) => ({ href: `/admin/verification?tab=${t.key}`, label: t.label, count: c[t.key] ?? undefined, active: t.key === tab }))} />
        </div>
      )}
      <div className="overflow-hidden rounded-xl border border-border bg-surface">{body}</div>
    </div>
  );
}
