import type { Metadata } from "next";
import Link from "next/link";
import { ClipboardList, Navigation } from "lucide-react";
import { FilterTabs, ListProvider, PendingRegion } from "@/components/data/list-controls";
import { LazyResultsMap } from "@/components/map/lazy";
import { QuickAccept } from "@/components/rescue/rescuer-actions";
import { RescueStatusBadge, UrgencyBadge } from "@/components/shared/status";
import { buttonClass } from "@/components/ui/button";
import { EmptyState, PageHeader } from "@/components/ui/layout-bits";
import { requirePermission } from "@/services/auth";
import { can } from "@pawmap/shared/permissions";
import { RESCUE_ANIMAL_TYPES, RESCUE_SITUATIONS } from "@pawmap/shared/constants";
import { formatRelative } from "@pawmap/shared/format";
import { getParam, type SearchParams } from "@pawmap/shared/list-params";
import { directionsUrl, labelOf, truncate } from "@/utils";
import { api } from "@/services/api-client";
import { type RescuerProfile, type RescuerCase } from "@pawmap/shared/types";

type Cases = {
  profile: RescuerProfile;
  all: RescuerCase[];
};

export const metadata: Metadata = { title: "Assigned cases" };

const ACTIVE = ["assigned", "accepted", "in_progress"];

export default async function RescuerCases({ searchParams }: { searchParams: Promise<SearchParams> }) {
  const canRespond = can(await requirePermission("cases.view"), "cases.edit");
  const status = getParam(await searchParams, "status");
  const { profile, all } = await api<Cases>("/api/rescuer/cases");
  const cases = status && ACTIVE.includes(status) ? all.filter((c) => c.status === status) : all;
  const count = (s: string) => all.filter((c) => c.status === s).length;
  const points = [
    ...cases.map((c) => ({ id: String(c.id), lat: c.latitude, lng: c.longitude, label: c.reference_code, kind: "rescue" as const, href: `/rescuer/cases/${c.id}` })),
    ...(profile.base_latitude != null && profile.base_longitude != null ? [{ id: "base", lat: profile.base_latitude, lng: profile.base_longitude, label: "Your base", kind: "home" as const }] : []),
  ];

  return (
    <div className="animate-fade-in">
      <PageHeader title="Assigned cases" description="Cases assigned to you, most urgent first. Closed cases move to your rescue history." />
      <ListProvider>
        <FilterTabs
          name="status"
          className="mb-4"
          options={[
            { value: "", label: "All active", count: all.length },
            { value: "assigned", label: "New", count: count("assigned") },
            { value: "accepted", label: "Accepted", count: count("accepted") },
            { value: "in_progress", label: "In progress", count: count("in_progress") },
          ]}
        />
        <PendingRegion>
          {cases.length === 0 ? (
            <div className="rounded-xl border border-border bg-surface">
              <EmptyState
                icon={<ClipboardList />}
                title={all.length ? "No cases with this status" : "No cases assigned to you"}
                description={all.length ? undefined : "When a coordinator assigns you a rescue, it appears here and you get a notification."}
                action={<Link href="/rescuer/history" className={buttonClass("secondary", "sm")}>View rescue history</Link>}
              />
            </div>
          ) : (
            <div className="grid gap-6 xl:grid-cols-[1fr_26rem]">
              <ul className="space-y-3">
                {cases.map((c) => (
                  <li key={c.id} className="rounded-xl border border-border bg-surface p-4 sm:p-5">
                    <div className="flex flex-wrap items-start justify-between gap-3">
                      <div className="min-w-0">
                        <div className="flex flex-wrap items-center gap-2">
                          <Link href={`/rescuer/cases/${c.id}`} className="font-medium hover:underline">
                            {c.animal_count > 1 ? `${c.animal_count} × ` : ""}{labelOf(RESCUE_ANIMAL_TYPES, c.animal_type)}, {labelOf(RESCUE_SITUATIONS, c.situation).toLowerCase()}
                          </Link>
                          <UrgencyBadge value={c.urgency} />
                          <RescueStatusBadge value={c.status} />
                        </div>
                        <p className="mt-1 text-sm text-muted-foreground">
                          <span className="font-mono text-xs">{c.reference_code}</span>{c.place && ` · ${c.place}`}
                          {c.distance_km != null && <> · <strong className="font-medium text-foreground">{c.distance_km} km</strong> from your base</>}
                        </p>
                      </div>
                      <span className="text-xs text-subtle-foreground">Assigned {formatRelative(c.assigned_at ?? c.created_at)}</span>
                    </div>
                    <p className="mt-3 text-sm">{truncate(c.description, 220)}</p>
                    {c.landmark && <p className="mt-1 text-sm text-muted-foreground">Landmark: {c.landmark}</p>}
                    <div className="mt-4 flex flex-wrap gap-2">
                      {c.status === "assigned" && canRespond && <QuickAccept reportId={c.id} refCode={c.reference_code} />}
                      <Link href={`/rescuer/cases/${c.id}`} className={buttonClass(c.status === "assigned" && canRespond ? "secondary" : "primary", "sm")}>Open case</Link>
                      <a href={directionsUrl(c.latitude, c.longitude)} target="_blank" rel="noreferrer" className={buttonClass("ghost", "sm")}><Navigation /> Directions</a>
                    </div>
                  </li>
                ))}
              </ul>
              <div className="h-80 overflow-hidden rounded-xl border border-border xl:sticky xl:top-24 xl:h-[calc(100dvh-7.5rem)]">
                <LazyResultsMap points={points} />
              </div>
            </div>
          )}
        </PendingRegion>
      </ListProvider>
    </div>
  );
}
