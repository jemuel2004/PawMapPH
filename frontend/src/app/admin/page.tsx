import type { Metadata } from "next";
import Link from "next/link";
import {
  ArrowUpRight, ChartColumn, ChevronRight, CircleCheckBig, Copy, FileWarning, Flag, Heart, Hourglass, House, Map, MessageSquareText,
  PawPrint, Search, Settings, Siren, Stethoscope, UserRoundSearch, Users, type LucideIcon,
} from "lucide-react";
import { BarList, TrendChart } from "@/components/charts/charts";
import { Avatar, EmptyState, Panel } from "@/components/ui/layout-bits";
import { IconTile, type TileTone } from "@/components/ui/icon-tile";
import { requireRole } from "@/services/auth";
import { can, type Permission } from "@pawmap/shared/permissions";
import { formatCompact, formatNumber, formatRelative } from "@pawmap/shared/format";
import { pluralize } from "@pawmap/shared/text";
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

type Queue = { label: string; count: number | null; href: string; icon: LucideIcon; tile: TileTone; tone: "danger" | "warning" | "neutral" };

const COUNT_TONE = {
  danger: "bg-danger-soft text-danger-foreground",
  warning: "bg-warning-soft text-warning-foreground",
  neutral: "bg-surface-muted text-foreground",
} as const;

// Static class names, so Tailwind sees each one.
const FIGURE_COLUMNS = ["", "sm:grid-cols-1", "sm:grid-cols-2", "sm:grid-cols-3", "sm:grid-cols-2 xl:grid-cols-4", "sm:grid-cols-3 xl:grid-cols-5"];

export default async function AdminDashboard() {
  const user = await requireRole("admin", "staff");
  const { q, s, weekly, categories, activity } = await api<Dashboard>("/api/admin/dashboard");
  // Waiting work opens where it is settled, or the list itself for people who can only look.
  const settle = (permission: Permission, queue: string, list: string) => (can(user, permission) ? `/admin/verification?tab=${queue}` : list);

  const queues = ([
    { label: q.urgent_pending ? `Rescue reports to review, ${q.urgent_pending} urgent` : "Rescue reports to review", count: q.pending_reports, href: "/admin/rescues?status=pending", icon: Siren, tile: "red", tone: q.urgent_pending ? "danger" : "warning" },
    { label: "Approved cases without a rescuer", count: q.unassigned, href: "/admin/rescues?status=approved", icon: UserRoundSearch, tile: "orange", tone: "warning" },
    { label: "Assignments not accepted in 6 hours", count: q.stale_assignments, href: "/admin/rescues?status=assigned", icon: Hourglass, tile: "amber", tone: "warning" },
    { label: "Lost and found posts to moderate", count: q.pending_lostfound, href: "/admin/lost-found?status=pending", icon: Search, tile: "blue", tone: "neutral" },
    { label: "Shelters to verify", count: q.pending_shelters, href: settle("shelters.approve", "shelters", "/admin/shelters?status=pending"), icon: House, tile: "green", tone: "neutral" },
    { label: "Veterinary listings to verify", count: q.pending_services, href: settle("services.approve", "services", "/admin/services?status=pending"), icon: Stethoscope, tile: "teal", tone: "neutral" },
    { label: "Corrections and feedback", count: q.open_feedback, href: "/admin/feedback", icon: MessageSquareText, tile: "violet", tone: "neutral" },
    { label: "Possible duplicates", count: q.duplicates, href: "/admin/duplicates", icon: Copy, tile: "slate", tone: "neutral" },
    { label: "Flagged animal records", count: q.flagged_records, href: settle("records.approve", "records", "/admin/records?verification=flagged"), icon: Flag, tile: "pink", tone: "neutral" },
    { label: "Imports with errors, last 30 days", count: q.import_problems, href: "/admin/datasets", icon: FileWarning, tile: "red", tone: "warning" },
  ] satisfies Queue[]).filter((x) => (x.count ?? 0) > 0);

  const figures = ([
    { label: "Animal records", value: s.records, hint: s.species === null ? undefined : `${formatNumber(s.species)} species and groups`, href: "/admin/records", icon: PawPrint, tone: "blue" },
    { label: "Active rescue cases", value: s.active_cases, href: "/admin/rescues?status=open", icon: Siren, tone: "accent" },
    { label: "Resolved this month", value: s.resolved_month, icon: CircleCheckBig, tone: "green" },
    { label: "Adoptions this month", value: s.adoptions_month, href: "/admin/adoptions", icon: Heart, tone: "pink" },
    { label: "Active accounts", value: s.users, href: "/admin/users", icon: Users, tone: "violet" },
  ] satisfies { label: string; value: number | null; hint?: string; href?: string; icon: LucideIcon; tone: TileTone }[]).filter((f) => f.value !== null);

  const shortcuts = [
    can(user, "rescues.view") && { label: "Rescue reports", href: "/admin/rescues", icon: Siren },
    can(user, "records.view") && { label: "Map", href: "/admin/map", icon: Map },
    can(user, "analytics.view") && { label: "Analytics", href: "/admin/analytics", icon: ChartColumn },
    { label: "Settings", href: "/admin/settings", icon: Settings },
  ].filter((x): x is { label: string; href: string; icon: LucideIcon } => !!x).slice(0, 3);

  const now = new Date();
  const hour = Number(new Intl.DateTimeFormat("en-PH", { timeZone: "Asia/Manila", hour: "numeric", hourCycle: "h23" }).format(now));
  const today = new Intl.DateTimeFormat("en-PH", { timeZone: "Asia/Manila", weekday: "long", month: "long", day: "numeric" }).format(now);
  const greeting = hour < 12 ? "Good morning" : hour < 18 ? "Good afternoon" : "Good evening";
  const summary = q.urgent_pending
    ? `${pluralize(q.urgent_pending, "urgent rescue report")} ${q.urgent_pending === 1 ? "needs" : "need"} review first.`
    : queues.length
      ? `${pluralize(queues.length, "queue")} ${queues.length === 1 ? "needs" : "need"} attention today.`
      : "You're all caught up. Nothing is waiting for you.";

  return (
    <div className="animate-fade-in space-y-6">
      <section className="banner relative overflow-hidden rounded-2xl px-5 py-6 shadow-sm sm:px-7 sm:py-7">
        <PawPrint className="pointer-events-none absolute -bottom-10 -right-6 size-48 rotate-[18deg] opacity-[0.08]" strokeWidth={1.5} aria-hidden />
        <div className="relative flex flex-col gap-5 lg:flex-row lg:items-end lg:justify-between">
          <div className="min-w-0">
            <p className="text-sm font-medium opacity-75">{today}</p>
            <h1 className="mt-1 font-display text-2xl font-semibold tracking-tight sm:text-[1.875rem]">{greeting}, {user.fullName.split(" ")[0]}</h1>
            <p className="mt-1.5 text-sm opacity-85">{summary}</p>
          </div>
          <nav aria-label="Shortcuts" className="flex flex-wrap gap-2">
            {shortcuts.map(({ label, href, icon: Icon }) => (
              <Link
                key={href}
                href={href}
                className="inline-flex h-9 items-center gap-2 rounded-lg bg-white/12 px-3.5 text-sm font-medium ring-1 ring-inset ring-white/20 backdrop-blur-sm transition-colors duration-150 hover:bg-white/20"
              >
                <Icon className="size-4" aria-hidden /> {label}
              </Link>
            ))}
          </nav>
        </div>
      </section>

      {figures.length > 0 && (
        <div className={cn("grid grid-cols-2 gap-3 max-sm:[&>:last-child:nth-child(odd)]:col-span-2", FIGURE_COLUMNS[figures.length])}>
          {figures.map((f) => {
            const body = (
              <>
                <div className="flex items-start justify-between">
                  <IconTile icon={f.icon} tone={f.tone} size="sm" />
                  {f.href && <ArrowUpRight className="size-4 text-subtle-foreground opacity-0 transition-opacity duration-150 group-hover:opacity-100" aria-hidden />}
                </div>
                <p className="mt-3 font-display tabular text-[1.75rem] font-semibold leading-8 text-foreground">{formatCompact(f.value!)}</p>
                <p className="mt-0.5 text-sm text-muted-foreground">{f.label}</p>
                {f.hint && <p className="mt-0.5 text-xs text-subtle-foreground">{f.hint}</p>}
              </>
            );
            const card = "block min-w-0 rounded-xl border border-border bg-surface p-4 shadow-xs";
            return f.href ? (
              <Link key={f.label} href={f.href} className={cn(card, "card-hover group")}>{body}</Link>
            ) : (
              <div key={f.label} className={card}>{body}</div>
            );
          })}
        </div>
      )}

      {/* Two columns that stack independently, so a long list on one side leaves no gap on the other. */}
      <div className="grid items-start gap-6 xl:grid-cols-2 [&>:only-child]:xl:col-span-2">
        <div className="min-w-0 space-y-6">
          <Panel title="Needs attention" description={queues.length ? `${pluralize(queues.length, "queue")} waiting` : "All queues are clear."} bodyClassName="p-0">
            {queues.length === 0 ? (
              <EmptyState icon={<CircleCheckBig />} title="You're all caught up" description="New reports and listings will show up here." />
            ) : (
              <ul className="divide-y divide-border">
                {queues.map((item) => (
                  <li key={item.href + item.label}>
                    <Link href={item.href} className="group flex items-center gap-3.5 px-5 py-3 transition-colors duration-150 hover:bg-surface-muted">
                      <IconTile icon={item.icon} tone={item.tile} size="sm" />
                      <span className="min-w-0 flex-1 text-sm font-medium text-foreground">{item.label}</span>
                      <span className={cn("tabular min-w-10 rounded-full px-2.5 py-0.5 text-center text-sm font-semibold", COUNT_TONE[item.tone])}>
                        {formatCompact(item.count!)}
                      </span>
                      <ChevronRight className="nudge size-4 shrink-0 text-subtle-foreground" aria-hidden />
                    </Link>
                  </li>
                ))}
              </ul>
            )}
          </Panel>
          {categories && <BarList title="Animal records by category" description="Observations and specimens" data={categories} valueLabel="Records" labelWidth={150} />}
        </div>
        {(weekly || activity) && (
          <div className="min-w-0 space-y-6">
            {weekly && (
              <TrendChart
                title="Rescue reports, last 12 weeks"
                description="Submitted and resolved each week"
                data={weekly}
                series={[{ key: "submitted", label: "Submitted" }, { key: "resolved", label: "Resolved" }]}
                height={240}
                empty="No rescue reports in the last 12 weeks"
              />
            )}
            {activity && (
              <Panel title="Recent activity" actions={<Link href="/admin/audit" className="link-grow text-sm font-medium text-primary">Audit log</Link>} bodyClassName="p-0">
                <ul className="divide-y divide-border">
                  {activity.map((a) => (
                    <li key={a.id} className="flex items-start gap-3 px-5 py-3 text-sm sm:items-center">
                      <Avatar name={a.actor_label ?? "System"} size="sm" />
                      <div className="min-w-0 flex-1 sm:flex sm:items-center sm:gap-3">
                        <p className="min-w-0 sm:flex-1">
                          <span className="font-medium">{a.actor_label ?? "System"}</span>{" "}
                          <span className="text-muted-foreground">{a.summary.charAt(0).toLowerCase() + a.summary.slice(1)}</span>
                        </p>
                        <time className="mt-0.5 block text-xs text-subtle-foreground sm:mt-0 sm:shrink-0">{formatRelative(a.created_at)}</time>
                      </div>
                    </li>
                  ))}
                </ul>
              </Panel>
            )}
          </div>
        )}
      </div>
    </div>
  );
}
