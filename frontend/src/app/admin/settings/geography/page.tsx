import type { Metadata } from "next";
import Link from "next/link";
import { ChevronRight, MapPinned } from "lucide-react";
import { FilterBar, ListProvider, PendingRegion } from "@/components/data/list-controls";
import { Badge } from "@/components/ui/badge";
import { EmptyState, Stat, StatStrip } from "@/components/ui/layout-bits";
import { Table, TD, TH, THead, TR } from "@/components/ui/table";
import { requirePermission } from "@/services/auth";
import { can } from "@pawmap/shared/permissions";
import { formatNumber } from "@pawmap/shared/format";
import { getParam, type SearchParams } from "@pawmap/shared/list-params";
import { api, qs } from "@/services/api-client";
import { ReassignButton } from "./reassign-button";

export const metadata: Metadata = { title: "Geographic areas" };

type Level = "region" | "province" | "city" | "barangay";
const CHILD: Record<Level, Level | null> = { region: "province", province: "city", city: "barangay", barangay: null };
const LEVEL_LABEL: Record<Level, string> = { region: "Regions", province: "Provinces", city: "Cities and municipalities", barangay: "Barangays" };

type Row = { code: string; name: string; kind: string | null; has_boundary: boolean; area_km2: string | null; children: number; records: number; reports: number };

type Geography = {
  totals: { regions: number; provinces: number; cities: number; barangays: number; barangays_mapped: number; unplaced: number; unplaced_reports: number };
  path: { region: string | null; region_name: string | null; province: string | null; province_name: string | null; city: string | null; city_name: string | null };
  level: Level;
  rows: Row[];
  matches: { level: Level; code: string; name: string; context: string }[];
};

export default async function GeographyPage({ searchParams }: { searchParams: Promise<SearchParams> }) {
  const canEdit = can(await requirePermission("settings.view"), "settings.manage");
  const sp = await searchParams;
  const q = getParam(sp, "q");
  const { totals, path, level, rows, matches } = await api<Geography>(`/api/admin/geography${qs(sp)}`);

  const hrefFor = (l: Level, code: string) => (l === "region" ? `?region=${code}` : l === "province" ? `?province=${code}` : l === "city" ? `?city=${code}` : null);
  const crumbs = [
    { label: "Philippines", href: "/admin/settings/geography" },
    ...(path.region ? [{ label: path.region_name!, href: `?region=${path.region}` }] : []),
    ...(path.province ? [{ label: path.province_name!, href: `?province=${path.province}` }] : []),
    ...(path.city ? [{ label: path.city_name!, href: `?city=${path.city}` }] : []),
  ];

  return (
    <div className="space-y-6">
      <StatStrip columns={5}>
        <Stat label="Regions" value={formatNumber(totals.regions)} />
        <Stat label="Provinces and districts" value={formatNumber(totals.provinces)} />
        <Stat label="Cities and municipalities" value={formatNumber(totals.cities)} />
        <Stat label="Barangays" value={formatNumber(totals.barangays)} hint={`${formatNumber(totals.barangays_mapped)} with boundaries`} />
        <Stat label="Records outside any area" value={formatNumber(totals.unplaced)} hint={totals.unplaced_reports ? `${totals.unplaced_reports} rescue reports` : "Offshore or not yet placed"} />
      </StatStrip>

      <div className="flex flex-col gap-3 rounded-xl border border-border bg-surface px-4 py-3 text-sm sm:flex-row sm:items-center sm:justify-between">
        <p className="text-muted-foreground">
          Codes and boundaries follow the Philippine Standard Geographic Code (PSA), from{" "}
          <a href="https://github.com/faeldon/philippines-json-maps" className="text-primary underline" target="_blank" rel="noreferrer">philippines-json-maps</a> (MIT license).
          Records are placed in an area by their coordinates{canEdit && "; run this after loading new boundaries or importing records"}.
        </p>
        {canEdit && <ReassignButton />}
      </div>

      <ListProvider>
        <FilterBar search="Region, province, city or barangay" />
        <PendingRegion>
          {q ? (
            matches.length === 0 ? (
              <EmptyState icon={<MapPinned />} title="No areas match" description="Check the spelling, or search a larger area." />
            ) : (
              <ul className="divide-y divide-border overflow-hidden rounded-xl border border-border bg-surface">
                {matches.map((m) => {
                  const href = m.level === "barangay" ? null : hrefFor(m.level, m.code);
                  return (
                    <li key={`${m.level}-${m.code}`} className="flex items-center gap-3 px-4 py-2.5 text-sm">
                      <Badge tone="neutral" className="w-24 justify-center">{m.level === "city" ? "City/mun." : m.level.charAt(0).toUpperCase() + m.level.slice(1)}</Badge>
                      <div className="min-w-0 flex-1">
                        {href ? <Link href={href} className="font-medium hover:underline">{m.name}</Link> : <span className="font-medium">{m.name}</span>}
                        {m.context && <span className="text-muted-foreground"> · {m.context}</span>}
                      </div>
                      <code className="text-xs text-subtle-foreground">{m.code}</code>
                    </li>
                  );
                })}
              </ul>
            )
          ) : (
            <>
              <nav aria-label="Area" className="mb-3 flex flex-wrap items-center gap-1 text-sm">
                {crumbs.map((c, i) => (
                  <span key={c.href} className="flex items-center gap-1">
                    {i > 0 && <ChevronRight className="size-3.5 text-subtle-foreground" aria-hidden />}
                    {i === crumbs.length - 1 ? <span className="font-medium" aria-current="page">{c.label}</span> : <Link href={c.href} className="text-muted-foreground hover:text-foreground hover:underline">{c.label}</Link>}
                  </span>
                ))}
              </nav>
              <div className="overflow-hidden rounded-xl border border-border bg-surface">
                <Table>
                  <THead>
                    <tr>
                      <TH>{LEVEL_LABEL[level]} <span className="font-normal text-subtle-foreground">({formatNumber(rows.length)})</span></TH>
                      <TH>PSGC code</TH>
                      <TH>Boundary</TH>
                      {level !== "barangay" && <TH className="text-right">Area</TH>}
                      {CHILD[level] && <TH className="text-right">{LEVEL_LABEL[CHILD[level]!]}</TH>}
                      <TH className="text-right">Animal records</TH>
                      <TH className="text-right">Rescue reports</TH>
                    </tr>
                  </THead>
                  <tbody>
                    {rows.map((r) => {
                      const href = hrefFor(level, r.code);
                      return (
                        <TR key={r.code}>
                          <TD>
                            {href ? <Link href={href} className="font-medium hover:underline">{r.name}</Link> : <span className="font-medium">{r.name}</span>}
                            {r.kind && r.kind !== "province" && r.kind !== "municipality" && <span className="ml-2 text-xs capitalize text-muted-foreground">{r.kind}</span>}
                          </TD>
                          <TD label="PSGC"><code className="text-xs text-muted-foreground">{r.code}</code></TD>
                          <TD label="Boundary" data-empty={r.has_boundary || undefined}>{r.has_boundary ? <span className="text-sm text-muted-foreground">Mapped</span> : <Badge tone="warning">Missing</Badge>}</TD>
                          {level !== "barangay" && <TD label="Area" className="tabular text-right text-muted-foreground">{r.area_km2 ? `${formatNumber(Number(r.area_km2))} km²` : "—"}</TD>}
                          {CHILD[level] && <TD label={LEVEL_LABEL[CHILD[level]!]} className="tabular text-right">{formatNumber(r.children)}</TD>}
                          <TD label="Animal records" className="tabular text-right">{formatNumber(r.records)}</TD>
                          <TD label="Rescue reports" className="tabular text-right">{formatNumber(r.reports)}</TD>
                        </TR>
                      );
                    })}
                  </tbody>
                </Table>
              </div>
            </>
          )}
        </PendingRegion>
      </ListProvider>
    </div>
  );
}
