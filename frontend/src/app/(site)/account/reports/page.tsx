import type { Metadata } from "next";
import Link from "next/link";
import { Siren } from "lucide-react";
import { RescueStatusBadge, UrgencyBadge } from "@/components/shared/status";
import { buttonClass } from "@/components/ui/button";
import { EmptyState } from "@/components/ui/layout-bits";
import { requireUser } from "@/services/auth";
import { RESCUE_ANIMAL_TYPES, RESCUE_SITUATIONS } from "@pawmap/shared/constants";
import { formatDate, formatRelative } from "@pawmap/shared/format";
import { getParam, type SearchParams } from "@pawmap/shared/list-params";
import { cn, labelOf } from "@/utils";
import { api, qs } from "@/services/api-client";

type MyReports = {
  rows: {
    id: number; reference_code: string; animal_type: string; situation: string; urgency: string; status: string;
    created_at: Date; updated_at: Date; place: string | null; rescuer: string | null;
  }[];
};

export const metadata: Metadata = { title: "My rescue reports" };

const FILTERS = [
  { value: "", label: "All" },
  { value: "open", label: "Open" },
  { value: "closed", label: "Closed" },
];

export default async function MyReportsPage({ searchParams }: { searchParams: Promise<SearchParams> }) {
  await requireUser();
  const filter = getParam(await searchParams, "show") ?? "";
  const { rows } = await api<MyReports>(`/api/account/reports${qs({ show: filter })}`);

  return (
    <div>
      <div className="mb-4 flex flex-wrap items-center justify-between gap-3">
        <div className="flex gap-1" role="tablist" aria-label="Filter reports">
          {FILTERS.map((f) => (
            <Link
              key={f.value}
              href={f.value ? `/account/reports?show=${f.value}` : "/account/reports"}
              role="tab"
              aria-selected={filter === f.value}
              className={cn("rounded-md px-3 py-1.5 text-sm", filter === f.value ? "bg-foreground text-background" : "text-muted-foreground hover:bg-surface-muted")}
            >
              {f.label}
            </Link>
          ))}
        </div>
        <Link href="/report" className={buttonClass("accent", "sm")}><Siren /> New report</Link>
      </div>

      {rows.length === 0 ? (
        <div className="rounded-xl border border-border bg-surface">
          <EmptyState
            icon={<Siren />}
            title={filter ? "No reports here" : "You haven't reported an animal yet"}
            description="Reports you submit appear here with every update from the team and the rescuer."
            action={<Link href="/report" className={buttonClass("accent", "sm")}>Report an animal in need</Link>}
          />
        </div>
      ) : (
        <ul className="space-y-2">
          {rows.map((r) => (
            <li key={r.id}>
              <Link href={`/account/reports/${r.id}`} className="block rounded-xl border border-border bg-surface p-4 transition-colors hover:border-border-strong hover:bg-surface-muted/40">
                <div className="flex flex-wrap items-start justify-between gap-2">
                  <div className="min-w-0">
                    <p className="font-medium">
                      {labelOf(RESCUE_ANIMAL_TYPES, r.animal_type)}, {labelOf(RESCUE_SITUATIONS, r.situation).toLowerCase()}
                    </p>
                    <p className="mt-0.5 text-sm text-muted-foreground">
                      {r.reference_code} · {r.place ?? "Location pinned"} · reported {formatDate(r.created_at)}
                    </p>
                  </div>
                  <div className="flex gap-1.5">
                    <UrgencyBadge value={r.urgency} />
                    <RescueStatusBadge value={r.status} />
                  </div>
                </div>
                <p className="mt-2 text-xs text-subtle-foreground">
                  {r.rescuer ? `Rescuer: ${r.rescuer} · ` : ""}Last update {formatRelative(r.updated_at)}
                </p>
              </Link>
            </li>
          ))}
        </ul>
      )}
    </div>
  );
}
