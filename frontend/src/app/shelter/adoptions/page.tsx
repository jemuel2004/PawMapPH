import type { Metadata } from "next";
import Link from "next/link";
import { HeartHandshake } from "lucide-react";
import { AnimalPhoto } from "@/components/shared/animal-photo";
import { FilterBar, FilterTabs, ListProvider, Pagination, PendingRegion } from "@/components/data/list-controls";
import { ExportMenu } from "@/components/data/export-menu";
import { Badge } from "@/components/ui/badge";
import { EmptyState, PageHeader, Stat, StatStrip } from "@/components/ui/layout-bits";
import { Table, TD, TH, THead, TR } from "@/components/ui/table";
import { requireShelterManager } from "@/services/auth";
import { can } from "@pawmap/shared/permissions";
import { WELLBEING_LABELS } from "@pawmap/shared/constants";
import { formatDate, formatNumber, formatPeso } from "@pawmap/shared/format";
import { readListParams, type SearchParams } from "@pawmap/shared/list-params";
import { labelOf } from "@/utils";
import { api, qs } from "@/services/api-client";

type Adoptions = {
  rows: { id: number; animal: string; animal_type: string; photo: string | null; adopter_name: string; adopted_on: Date; fee_paid: string | null; reference_code: string | null; followups: number; last_wellbeing: string | null; last_followup: Date | null }[];
  total: number;
  s: { all: number; year: number; followups: number; returned: number; online: number };
};

export const metadata: Metadata = { title: "Adoption history" };

const WELLBEING_TONE = { thriving: "success", adjusting: "info", concerns: "warning", returned: "danger" } as const;

export default async function AdoptionsPage({ searchParams }: { searchParams: Promise<SearchParams> }) {
  const user = await requireShelterManager("shelter_adoptions.view");
  const sp = await searchParams;
  const p = readListParams(sp, { sorts: ["adopted"] as const, defaultSort: "adopted" });
  const view = p.get("view");
  const { rows, total, s } = await api<Adoptions>(`/api/shelter/adoptions${qs(sp)}`);

  return (
    <div className="animate-fade-in">
      <PageHeader title="Adoption history" description="Every animal that went home from your shelter, and how they're doing." actions={can(user, "shelter_adoptions.export") && <ExportMenu dataset="adoptions" />} />
      <StatStrip columns={4} className="mb-6">
        <Stat label="Adoptions" value={formatNumber(s.all)} hint={`${formatNumber(s.online)} through AniMap applications`} />
        <Stat label="This year" value={formatNumber(s.year)} />
        <Stat label="Follow-ups recorded" value={formatNumber(s.followups)} />
        <Stat label="Returned" value={formatNumber(s.returned)} hint={s.all ? `${Math.round((s.returned / s.all) * 100)}% of adoptions` : undefined} />
      </StatStrip>
      <ListProvider>
        <FilterTabs
          name="view"
          className="mb-3"
          options={[
            { value: "", label: "All adoptions" },
            { value: "due", label: "Follow-up due" },
            { value: "concerns", label: "Concerns raised" },
          ]}
        />
        <FilterBar search="Animal or adopter" />
        <PendingRegion className="overflow-hidden rounded-xl border border-border bg-surface">
          {rows.length === 0 ? (
            <EmptyState icon={<HeartHandshake />} title={view ? "Nothing here" : "No adoptions yet"} description={view === "due" ? "Every recent adoption has had a check-in." : "Completed adoptions appear here."} />
          ) : (
            <Table>
              <THead>
                <tr>
                  <TH>Animal</TH>
                  <TH>Adopter</TH>
                  <TH>Adopted</TH>
                  <TH>Fee</TH>
                  <TH>Latest check-in</TH>
                </tr>
              </THead>
              <tbody>
                {rows.map((r) => (
                  <TR key={r.id}>
                    <TD>
                      <Link href={`/shelter/adoptions/${r.id}`} className="group flex items-center gap-3">
                        <AnimalPhoto photoId={r.photo} type={r.animal_type} alt={r.animal} className="size-9 rounded-md" sizes="sm" />
                        <span className="font-medium group-hover:underline">{r.animal}</span>
                      </Link>
                    </TD>
                    <TD>
                      {r.adopter_name}
                      <span className="block text-xs text-subtle-foreground">{r.reference_code ? <>Application <span className="whitespace-nowrap">{r.reference_code}</span></> : "In-person adoption"}</span>
                    </TD>
                    <TD label="Adopted" className="whitespace-nowrap text-muted-foreground">{formatDate(r.adopted_on)}</TD>
                    <TD label="Fee" className="tabular whitespace-nowrap text-muted-foreground">{r.fee_paid ? formatPeso(Number(r.fee_paid)) : "—"}</TD>
                    <TD>
                      {r.last_wellbeing ? (
                        <span className="flex flex-wrap items-center gap-2">
                          <Badge tone={WELLBEING_TONE[r.last_wellbeing as keyof typeof WELLBEING_TONE] ?? "neutral"}>{labelOf(WELLBEING_LABELS, r.last_wellbeing)}</Badge>
                          <span className="text-xs text-subtle-foreground">{formatDate(r.last_followup!)} · {r.followups} total</span>
                        </span>
                      ) : <span className="text-sm text-subtle-foreground">No follow-up yet</span>}
                    </TD>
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
