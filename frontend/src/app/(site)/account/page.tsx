import type { Metadata } from "next";
import Link from "next/link";
import { ArrowRight, Heart, LayoutDashboard, Search, Siren } from "lucide-react";
import { ApplicationStatusBadge, LostFoundStatusBadge, RescueStatusBadge } from "@/components/shared/status";
import { buttonClass } from "@/components/ui/button";
import { EmptyState, Panel } from "@/components/ui/layout-bits";
import { requireUser } from "@/services/auth";
import { can } from "@pawmap/shared/permissions";
import { LF_KIND_LABELS, RESCUE_ANIMAL_TYPES, ROLE_HOME } from "@pawmap/shared/constants";
import { formatRelative } from "@pawmap/shared/format";
import { labelOf } from "@/utils";
import { api } from "@/services/api-client";

type Overview = {
  reports: { id: number; reference_code: string; animal_type: string; status: string; updated_at: Date; place: string | null }[];
  posts: { id: number; reference_code: string; kind: string; pet_name: string | null; animal_type: string; status: string; created_at: Date }[];
  applications: { id: number; reference_code: string; status: string; animal_name: string; shelter_name: string; updated_at: Date }[];
};

export const metadata: Metadata = { title: "My account" };

export default async function AccountOverview() {
  const user = await requireUser();
  const { reports, posts, applications } = await api<Overview>("/api/account/overview");

  return (
    <div className="space-y-6">
      {user.role !== "client" && (
        <div className="flex flex-col gap-3 rounded-xl border border-border bg-surface p-4 sm:flex-row sm:items-center sm:justify-between">
          <p className="text-sm">Your work as {user.roleName} is in your dashboard.</p>
          <Link href={ROLE_HOME[user.role]} className={buttonClass("primary", "sm")}><LayoutDashboard /> Open dashboard</Link>
        </div>
      )}

      <div className="grid items-start gap-6 lg:grid-cols-2">
        <Panel
          title="Rescue reports"
          actions={<Link href="/account/reports" className="text-sm text-primary hover:underline">View all</Link>}
          bodyClassName="p-0"
        >
          {reports.length === 0 ? (
            <EmptyState icon={<Siren />} title="No reports yet" description="When you report an animal in need, you can follow its progress here." action={can(user, "reporting.create") && <Link href="/report" className={buttonClass("accent", "sm")}>Report a rescue</Link>} />
          ) : (
            <ul className="divide-y divide-border">
              {reports.map((r) => (
                <li key={r.id}>
                  <Link href={`/account/reports/${r.id}`} className="flex items-center justify-between gap-3 px-5 py-3 hover:bg-surface-muted">
                    <span className="min-w-0">
                      <span className="block text-sm font-medium">{r.reference_code} · {labelOf(RESCUE_ANIMAL_TYPES, r.animal_type)}</span>
                      <span className="block truncate text-xs text-muted-foreground">Updated {formatRelative(r.updated_at)}{r.place && ` · ${r.place}`}</span>
                    </span>
                    <RescueStatusBadge value={r.status} />
                  </Link>
                </li>
              ))}
            </ul>
          )}
        </Panel>

        <div className="space-y-6">
          <Panel title="Lost and found posts" actions={<Link href="/account/lost-found" className="text-sm text-primary hover:underline">View all</Link>} bodyClassName="p-0">
            {posts.length === 0 ? (
              <EmptyState icon={<Search />} title="No posts" description="Post a lost or found pet to see possible matches." action={can(user, "posts.create") && <Link href="/lost-found/new" className={buttonClass("secondary", "sm")}>Post a pet</Link>} />
            ) : (
              <ul className="divide-y divide-border">
                {posts.map((p) => (
                  <li key={p.id}>
                    <Link href={`/lost-found/${p.id}`} className="flex items-center justify-between gap-3 px-5 py-3 hover:bg-surface-muted">
                      <span className="text-sm"><span className="font-medium">{labelOf(LF_KIND_LABELS, p.kind)}:</span> {p.pet_name ?? p.animal_type}</span>
                      <LostFoundStatusBadge value={p.status} />
                    </Link>
                  </li>
                ))}
              </ul>
            )}
          </Panel>

          {user.role === "client" && (
            <Panel title="Adoption applications" actions={<Link href="/account/applications" className="text-sm text-primary hover:underline">View all</Link>} bodyClassName="p-0">
              {applications.length === 0 ? (
                <EmptyState icon={<Heart />} title="No applications" description="Find an animal to adopt from a verified shelter." action={<Link href="/adopt" className={buttonClass("secondary", "sm")}>Browse animals <ArrowRight /></Link>} />
              ) : (
                <ul className="divide-y divide-border">
                  {applications.map((a) => (
                    <li key={a.id} className="flex items-center justify-between gap-3 px-5 py-3">
                      <span className="min-w-0 text-sm">
                        <span className="block font-medium">{a.animal_name}</span>
                        <span className="block truncate text-xs text-muted-foreground">{a.shelter_name} · {a.reference_code}</span>
                      </span>
                      <ApplicationStatusBadge value={a.status} />
                    </li>
                  ))}
                </ul>
              )}
            </Panel>
          )}
        </div>
      </div>
    </div>
  );
}
