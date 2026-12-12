import type { Metadata } from "next";
import Link from "next/link";
import { ChevronRight, CircleCheckBig } from "lucide-react";
import { BarList, TrendChart } from "@/components/charts/charts";
import { EmptyState, PageHeader, Panel, Stat, StatStrip } from "@/components/ui/layout-bits";
import { requireRole } from "@/services/auth";
import { can, type Permission } from "@pawmap/shared/permissions";
import { formatCompact, formatNumber, formatRelative } from "@pawmap/shared/format";
import { cn } from "@/utils";
import { api } from "@/services/api-client";

/** Figures and lists outside the person's role are null. */
type Dashboard = {
  q: Record<string, number | null>;
  s: Record<string, number | null>;
  weekly: { label: string; submitted: number; resolved: number }[] | null;
  categories: { label: string; value: number }[] | null;
  activity: { id: number; actor_label: string | null; summary: string; created_at: Date }[] | null;
};

export const metadata: Metadata = { title: "Admin dashboard" };

type Queue = { label: string; count: number | null; href: string; tone: "danger" | "warning" | "neutral" };

export default async function AdminDashboard() {
  const user = await requireRole("admin", "staff");
  const { q, s, weekly, categories, activity } = await api<Dashboard>("/api/admin/dashboard");
  // Waiting work opens where it is settled, or the list itself for people who can only look.
  const settle = (permission: Permission, queue: string, list: string) => (can(user, permission) ? `/admin/verification?tab=${queue}` : list);

  const queues = ([
    { label: `rescue report${q.pending_reports === 1 ? "" : "s"} waiting for review${q.urgent_pending ? ` (${q.urgent_pending} urgent)` : ""}`, count: q.pending_reports, href: "/admin/rescues?status=pending", tone: q.urgent_pending ? "danger" : "warning" },
    { label: "approved cases without a rescuer", count: q.unassigned, href: "/admin/rescues?status=approved", tone: "warning" },
    { label: "assignments not accepted after 6 hours", count: q.stale_assignments, href: "/admin/rescues?status=assigned", tone: "warning" },
    { label: "lost and found posts to moderate", count: q.pending_lostfound, href: "/admin/lost-found?status=pending", tone: "neutral" },
    { label: "shelters waiting for verification", count: q.pending_shelters, href: settle("shelters.approve", "shelters", "/admin/shelters?status=pending"), tone: "neutral" },
    { label: "veterinary listings not yet verified", count: q.pending_services, href: settle("services.approve", "services", "/admin/services?status=pending"), tone: "neutral" },
    { label: "open corrections and feedback", count: q.open_feedback, href: "/admin/feedback", tone: "neutral" },
    { label: "possible duplicate records", count: q.duplicates, href: "/admin/duplicates", tone: "neutral" },
    { label: "flagged animal records", count: q.flagged_records, href: settle("records.approve", "records", "/admin/records?verification=flagged"), tone: "neutral" },
    { label: "imports with errors in the last 30 days", count: q.import_problems, href: "/admin/datasets", tone: "warning" },
  ] satisfies Queue[]).filter((x) => (x.count ?? 0) > 0);
  const figures = [
    { label: "Animal records", value: s.records, hint: s.species === null ? undefined : `${formatNumber(s.species)} species and groups`, href: "/admin/records" },
    { label: "Active rescue cases", value: s.active_cases, href: "/admin/rescues?status=open" },
    { label: "Resolved this month", value: s.resolved_month },
    { label: "Adoptions this month", value: s.adoptions_month, href: "/admin/adoptions" },
    { label: "Active accounts", value: s.users, href: "/admin/users" },
  ].filter((f) => f.value !== null);

  const hour = Number(new Intl.DateTimeFormat("en-PH", { timeZone: "Asia/Manila", hour: "numeric", hourCycle: "h23" }).format(new Date()));
  const greeting = hour < 12 ? "Good morning" : hour < 18 ? "Good afternoon" : "Good evening";

  return (
    <div>
      <PageHeader title={`${greeting}, ${user.fullName.split(" ")[0]}`} description="Here's what needs attention across PawMap PH today." />

      {figures.length > 0 && (
        <StatStrip className="mb-6">
          {figures.map((f) => <Stat key={f.label} label={f.label} value={formatCompact(f.value!)} hint={f.hint} href={f.href} />)}
        </StatStrip>
      )}

      <div className="grid items-start gap-6 xl:grid-cols-2 [&>:only-child]:xl:col-span-2">
        <Panel title="Needs attention" description={queues.length ? `${queues.length} ${queues.length === 1 ? "queue is" : "queues are"} waiting` : "All queues are clear."} bodyClassName="p-0">
          {queues.length === 0 ? (
            <EmptyState icon={<CircleCheckBig />} title="You're all caught up" description="New reports and listings will show up here." />
          ) : (
            <ul className="divide-y divide-border">
              {queues.map((item) => (
                <li key={item.href + item.label}>
                  <Link href={item.href} className="group flex items-center gap-4 px-5 py-3.5 transition-colors duration-150 hover:bg-surface-muted">
                    <span
                      className={cn(
                        "tabular min-w-14 rounded-lg px-2 py-1.5 text-center text-sm font-semibold",
                        item.tone === "danger" ? "bg-danger-soft text-danger-foreground" : item.tone === "warning" ? "bg-warning-soft text-warning-foreground" : "bg-surface-muted text-foreground",
                      )}
                    >
                      {formatCompact(item.count!)}
                    </span>
                    <span className="flex-1 text-sm">{item.label}</span>
                    <ChevronRight className="nudge size-4 text-subtle-foreground" aria-hidden />
                  </Link>
                </li>
              ))}
            </ul>
          )}
        </Panel>
        {weekly && (
          <TrendChart
            title="Rescue reports, last 12 weeks"
            description="Reports submitted and cases resolved per week"
            data={weekly}
            series={[{ key: "submitted", label: "Submitted" }, { key: "resolved", label: "Resolved" }]}
            height={240}
            empty="No rescue reports in the last 12 weeks"
          />
        )}
        {categories && <BarList title="Animal records by category" description="Imported observation and specimen records" data={categories} valueLabel="Records" labelWidth={150} />}
        {activity && (
          <Panel title="Recent activity" actions={<Link href="/admin/audit" className="link-grow text-sm font-medium text-primary">Audit log</Link>} bodyClassName="p-0">
            <ul className="divide-y divide-border">
              {activity.map((a) => (
                <li key={a.id} className="flex gap-3 px-5 py-3 text-sm">
                  <span className="min-w-0 flex-1">
                    <span className="font-medium">{a.actor_label ?? "System"}</span>{" "}
                    <span className="text-muted-foreground">{a.summary.charAt(0).toLowerCase() + a.summary.slice(1)}</span>
                  </span>
                  <time className="shrink-0 text-xs text-subtle-foreground">{formatRelative(a.created_at)}</time>
                </li>
              ))}
            </ul>
          </Panel>
        )}
      </div>
    </div>
  );
}
