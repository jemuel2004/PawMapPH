import type { Metadata } from "next";
import Link from "next/link";
import { ChevronRight, MapPin } from "lucide-react";
import { LazyResultsMap } from "@/components/map/lazy";
import { AvailabilitySwitch, QuickAccept } from "@/components/rescue/rescuer-actions";
import { RescueStatusBadge, UrgencyBadge } from "@/components/shared/status";
import { EmptyState, PageHeader, Panel, Stat, StatStrip } from "@/components/ui/layout-bits";
import { requireRole } from "@/services/auth";
import { can } from "@pawmap/shared/permissions";
import { RESCUE_ANIMAL_TYPES, RESCUE_SITUATIONS, ROLE_LABELS } from "@pawmap/shared/constants";
import { formatDuration, formatNumber, formatRelative } from "@pawmap/shared/format";
import { labelOf } from "@/utils";
import { api } from "@/services/api-client";
import { type RescuerProfile, type RescuerCase } from "@pawmap/shared/types";

type Dashboard = {
  profile: RescuerProfile;
  cases: RescuerCase[];
  stats: { resolved_month: number; resolved_total: number; animals: number; response_h: number | null };
  updates: { id: number; report_id: number; reference_code: string; body: string | null; status_to: string | null; kind: string; author: string | null; author_role: string | null; created_at: Date }[];
};

export const metadata: Metadata = { title: "Rescuer dashboard" };

function CaseRow({ c, action }: { c: RescuerCase; action?: React.ReactNode }) {
  return (
    <li className="flex items-center gap-3 px-4 py-3 sm:px-5">
      <Link href={`/rescuer/cases/${c.id}`} className="group min-w-0 flex-1">
        <div className="flex flex-wrap items-center gap-2">
          <span className="font-medium group-hover:underline">{labelOf(RESCUE_ANIMAL_TYPES, c.animal_type)}, {labelOf(RESCUE_SITUATIONS, c.situation).toLowerCase()}</span>
          <UrgencyBadge value={c.urgency} />
          {c.status !== "assigned" && <RescueStatusBadge value={c.status} />}
        </div>
        <p className="mt-0.5 truncate text-sm text-muted-foreground">
          <span className="font-mono text-xs">{c.reference_code}</span>{c.place && ` · ${c.place}`}
          {c.distance_km != null && ` · ${c.distance_km} km from your base`}
        </p>
        <p className="text-xs text-subtle-foreground">Assigned {c.assigned_at ? formatRelative(c.assigned_at) : formatRelative(c.created_at)}</p>
      </Link>
      {action || <ChevronRight className="size-4 shrink-0 text-subtle-foreground" aria-hidden />}
    </li>
  );
}

export default async function RescuerDashboard() {
  const user = await requireRole("rescuer");
  const canRespond = can(user, "cases.edit");
  const { profile, cases, stats, updates } = await api<Dashboard>("/api/rescuer/dashboard");
  const waiting = cases.filter((c) => c.status === "assigned");
  const active = cases.filter((c) => c.status !== "assigned");
  const hour = Number(new Intl.DateTimeFormat("en-PH", { timeZone: "Asia/Manila", hour: "numeric", hourCycle: "h23" }).format(new Date()));
  const greeting = hour < 12 ? "Good morning" : hour < 18 ? "Good afternoon" : "Good evening";
  const points = [
    ...cases.map((c) => ({ id: String(c.id), lat: c.latitude, lng: c.longitude, label: c.reference_code, kind: "rescue" as const, href: `/rescuer/cases/${c.id}` })),
    ...(profile.base_latitude != null && profile.base_longitude != null ? [{ id: "base", lat: profile.base_latitude, lng: profile.base_longitude, label: "Your base", kind: "home" as const }] : []),
  ];

  const header = (
    <PageHeader
      title={`${greeting}, ${user.fullName.split(" ")[0]}`}
      description={profile.organization ?? "Thank you for helping animals in your area."}
      actions={<AvailabilitySwitch value={profile.availability} />}
    />
  );

  if (!can(user, "cases.view")) {
    return (
      <div className="animate-fade-in">
        {header}
        <div className="rounded-xl border border-border bg-surface">
          <EmptyState title="Your role doesn't include rescue cases" description="You can still set your availability and keep your profile up to date. Ask an administrator if you should be handling cases." />
        </div>
      </div>
    );
  }

  return (
    <div className="animate-fade-in">
      {header}

      {profile.base_latitude == null && (
        <div className="mb-6 flex gap-3 rounded-lg border border-warning/40 bg-warning-soft px-4 py-3 text-sm text-warning-foreground">
          <MapPin className="mt-0.5 size-4 shrink-0" aria-hidden />
          <p>Set your base location so coordinators can send you nearby cases. <Link href="/rescuer/profile" className="font-medium underline">Update your profile</Link></p>
        </div>
      )}

      <StatStrip columns={5} className="mb-6">
        <Stat label="Waiting for you" value={waiting.length} hint={waiting.length ? "Accept or decline soon" : "No new cases"} href="/rescuer/cases?status=assigned" />
        <Stat label="Active cases" value={active.length} href="/rescuer/cases" />
        <Stat label="Resolved this month" value={formatNumber(stats.resolved_month)} />
        <Stat label="Animals helped" value={formatNumber(stats.animals)} hint={`${formatNumber(stats.resolved_total)} cases resolved`} href="/rescuer/history" />
        <Stat label="Your median response" value={formatDuration(stats.response_h)} hint="Assigned to accepted" />
      </StatStrip>

      <div className="grid gap-6 xl:grid-cols-[1.2fr_1fr]">
        <div className="space-y-6">
          <Panel
            title="Waiting for your response"
            description={waiting.length && canRespond ? "Accept to let the reporter know help is coming. Open a case to decline with a reason." : undefined}
            bodyClassName="p-0"
          >
            {waiting.length === 0 ? (
              <p className="px-5 py-4 text-sm text-muted-foreground">No new assignments. You&apos;ll get a notification when a coordinator assigns you a case.</p>
            ) : (
              <ul className="divide-y divide-border">
                {waiting.map((c) => <CaseRow key={c.id} c={c} action={canRespond && <QuickAccept reportId={c.id} refCode={c.reference_code} />} />)}
              </ul>
            )}
          </Panel>
          <Panel title="Your active cases" bodyClassName="p-0" actions={active.length > 0 && <Link href="/rescuer/cases" className="text-sm text-primary hover:underline">All cases</Link>}>
            {active.length === 0 ? (
              <EmptyState title="No active cases" description="Accepted cases stay here until you record an outcome." />
            ) : (
              <ul className="divide-y divide-border">{active.map((c) => <CaseRow key={c.id} c={c} />)}</ul>
            )}
          </Panel>
        </div>
        <div className="space-y-6">
          {points.length > 0 && (
            <Panel title="Case map" bodyClassName="p-0">
              <div className="h-72 overflow-hidden rounded-b-lg">
                <LazyResultsMap points={points} />
              </div>
            </Panel>
          )}
          <Panel title="Recent updates on your cases" bodyClassName="p-0">
            {updates.length === 0 ? (
              <p className="px-5 py-4 text-sm text-muted-foreground">Notes from reporters and coordinators appear here.</p>
            ) : (
              <ul className="divide-y divide-border">
                {updates.map((u) => (
                  <li key={u.id}>
                    <Link href={`/rescuer/cases/${u.report_id}`} className="block px-5 py-3 text-sm hover:bg-surface-muted">
                      <p>
                        <span className="font-medium">{u.author ?? "System"}</span>
                        {u.author_role && <span className="text-muted-foreground"> ({labelOf(ROLE_LABELS, u.author_role).toLowerCase()})</span>}
                        <span className="text-muted-foreground"> on </span>
                        <span className="font-mono text-xs">{u.reference_code}</span>
                      </p>
                      <p className="mt-0.5 line-clamp-2 text-muted-foreground">{u.body ?? (u.status_to ? `Status changed to ${u.status_to.replace(/_/g, " ")}` : "Updated the case")}</p>
                      <p className="mt-0.5 text-xs text-subtle-foreground">{formatRelative(u.created_at)}</p>
                    </Link>
                  </li>
                ))}
              </ul>
            )}
          </Panel>
        </div>
      </div>
    </div>
  );
}
