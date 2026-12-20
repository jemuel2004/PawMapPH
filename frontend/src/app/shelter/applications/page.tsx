import type { Metadata } from "next";
import Link from "next/link";
import { Inbox, X } from "lucide-react";
import { AnimalPhoto } from "@/components/shared/animal-photo";
import { FilterBar, FilterTabs, ListProvider, Pagination, PendingRegion } from "@/components/data/list-controls";
import { ApplicationStatusBadge } from "@/components/shared/status";
import { EmptyState, PageHeader } from "@/components/ui/layout-bits";
import { Table, TD, TH, THead, TR } from "@/components/ui/table";
import { requireShelterManager } from "@/services/auth";
import { HOME_OWNERSHIP_LABELS, HOME_TYPE_LABELS } from "@pawmap/shared/constants";
import { formatRelative } from "@pawmap/shared/format";
import { readListParams, type SearchParams } from "@pawmap/shared/list-params";
import { labelOf } from "@/utils";
import { api, qs } from "@/services/api-client";

type Applications = {
  rows: { id: number; reference_code: string; status: string; applicant: string; animal: string; animal_type: string; photo: string | null; home_type: string; home_ownership: string; has_children: boolean; other_pets: string | null; created_at: Date; updated_at: Date }[];
  total: number;
  counts: { status: string; n: number }[];
  scope: { name: string };
};

export const metadata: Metadata = { title: "Adoption applications" };

const GROUPS: Record<string, string[]> = {
  review: ["submitted", "under_review"],
  interview: ["interview"],
  approved: ["approved"],
  closed: ["completed", "rejected", "withdrawn"],
};

export default async function ApplicationsPage({ searchParams }: { searchParams: Promise<SearchParams> }) {
  await requireShelterManager("shelter_applications.view");
  const sp = await searchParams;
  const p = readListParams(sp, { sorts: ["created"] as const, defaultSort: "created", defaultDir: "asc" });
  const tab = p.get("status");
  const { rows, total, counts, scope } = await api<Applications>(`/api/shelter/applications${qs(sp)}`);
  const count = (keys: string[]) => counts.filter((c) => keys.includes(c.status)).reduce((s, c) => s + c.n, 0);

  return (
    <div className="animate-fade-in">
      <PageHeader title="Adoption applications" description="Oldest first, so no family waits too long for an answer." />
      <ListProvider>
        {scope && (
          <div className="mb-3 flex items-center gap-2 text-sm">
            <span className="text-muted-foreground">Showing applications for</span>
            <span className="font-medium">{scope.name}</span>
            <Link href="/shelter/applications" className="inline-flex items-center gap-1 text-muted-foreground hover:text-foreground"><X className="size-3.5" aria-hidden /> All animals</Link>
          </div>
        )}
        <FilterTabs
          name="status"
          className="mb-3"
          options={[
            { value: "", label: "Open", count: count([...GROUPS.review, ...GROUPS.interview, ...GROUPS.approved]) },
            { value: "review", label: "To review", count: count(GROUPS.review) },
            { value: "interview", label: "Interview", count: count(GROUPS.interview) },
            { value: "approved", label: "Approved", count: count(GROUPS.approved) },
            { value: "closed", label: "Closed", count: count(GROUPS.closed) },
          ]}
        />
        <FilterBar search="Applicant, animal or reference" />
        <PendingRegion className="overflow-hidden rounded-xl border border-border bg-surface">
          {rows.length === 0 ? (
            <EmptyState icon={<Inbox />} title="No applications here" description={tab ? "Try another tab." : "New applications appear here and in your notifications."} />
          ) : (
            <Table fits="md">
              <THead>
                <tr>
                  <TH>Applicant</TH>
                  <TH>Animal</TH>
                  <TH>Home</TH>
                  <TH>Status</TH>
                  <TH>{tab === "closed" ? "Closed" : "Waiting"}</TH>
                </tr>
              </THead>
              <tbody>
                {rows.map((r) => (
                  <TR key={r.id}>
                    <TD>
                      <Link href={`/shelter/applications/${r.id}`} className="font-medium hover:underline">{r.applicant}</Link>
                      <p className="whitespace-nowrap font-mono text-xs text-subtle-foreground">{r.reference_code}</p>
                    </TD>
                    <TD>
                      <span className="flex items-center gap-2">
                        <AnimalPhoto photoId={r.photo} type={r.animal_type} alt={r.animal} className="size-8 rounded" sizes="sm" />
                        {r.animal}
                      </span>
                    </TD>
                    <TD className="text-muted-foreground">
                      {labelOf(HOME_TYPE_LABELS, r.home_type)}, {labelOf(HOME_OWNERSHIP_LABELS, r.home_ownership).toLowerCase()}
                      <span className="block text-xs">{[r.has_children && "children at home", r.other_pets && "has other pets"].filter(Boolean).join(" · ") || "No children or other pets"}</span>
                    </TD>
                    <TD><ApplicationStatusBadge value={r.status} /></TD>
                    <TD label={tab === "closed" ? "Closed" : "Sent"} className="whitespace-nowrap text-muted-foreground">{formatRelative(tab === "closed" ? r.updated_at : r.created_at)}</TD>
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
