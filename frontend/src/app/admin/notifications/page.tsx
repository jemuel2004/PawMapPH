import type { Metadata } from "next";
import { Badge } from "@/components/ui/badge";
import { PageHeader, Panel } from "@/components/ui/layout-bits";
import { requireRole } from "@/services/auth";
import { ANNOUNCEMENT_AUDIENCE_LABELS, ANNOUNCEMENT_LEVEL_LABELS } from "@pawmap/shared/constants";
import { formatDateTime } from "@pawmap/shared/format";
import { labelOf } from "@/utils";
import { AnnouncementDialog, DeleteAnnouncement, EventRow, type AnnouncementValues } from "./controls";
import { api } from "@/services/api-client";

type Overview = {
  announcements: (AnnouncementValues & { created_at: Date; author: string | null; live: boolean; dismissed: number })[];
  events: { key: string; name: string; description: string | null; audience: string; enabled: boolean; title_template: string; body_template: string; sent_30d: number }[];
  stats: { sent: number; unread: number };
};

export const metadata: Metadata = { title: "Notifications" };

export default async function NotificationsAdmin() {
  await requireRole("admin");
  const { announcements, events, stats } = await api<Overview>("/api/admin/notifications");

  return (
    <div className="animate-fade-in">
      <PageHeader title="Notifications and announcements" description={`${stats.sent.toLocaleString()} notifications sent in the last 30 days; ${stats.unread.toLocaleString()} still unread.`} />
      <div className="space-y-6">
        <Panel title="Announcements" description="Banners shown at the top of the site or dashboards for the chosen audience." actions={<AnnouncementDialog />} bodyClassName="p-0">
          {announcements.length === 0 ? <p className="px-5 py-4 text-sm text-muted-foreground">No announcements yet.</p> : (
            <ul className="divide-y divide-border">
              {announcements.map((a) => (
                <li key={a.id} className="flex flex-col gap-2 px-5 py-4 sm:flex-row sm:items-start sm:justify-between">
                  <div className="min-w-0">
                    <div className="flex flex-wrap items-center gap-2">
                      <p className="font-medium">{a.title}</p>
                      {a.live ? <Badge tone="success" dot>Live</Badge> : a.is_published ? <Badge tone="neutral">Scheduled or ended</Badge> : <Badge tone="outline">Draft</Badge>}
                      <Badge tone={a.level === "critical" ? "danger" : a.level === "warning" ? "warning" : "info"}>{labelOf(ANNOUNCEMENT_LEVEL_LABELS, a.level)}</Badge>
                    </div>
                    <p className="mt-1 text-sm text-muted-foreground">{a.body}</p>
                    <p className="mt-1 text-xs text-subtle-foreground">
                      {labelOf(ANNOUNCEMENT_AUDIENCE_LABELS, a.audience)} · {formatDateTime(a.starts_at)}{a.ends_at ? ` to ${formatDateTime(a.ends_at)}` : ", no end date"} · dismissed by {a.dismissed}
                    </p>
                  </div>
                  <div className="flex shrink-0 gap-1">
                    <AnnouncementDialog announcement={a} />
                    <DeleteAnnouncement id={a.id} title={a.title} />
                  </div>
                </li>
              ))}
            </ul>
          )}
        </Panel>

        <Panel title="System notifications" description="Sent automatically when something happens. Turn off what your team doesn't need, or reword the messages. Placeholders like {{ref}} are filled in." bodyClassName="p-0">
          <ul className="divide-y divide-border">
            {events.map((e) => <EventRow key={e.key} event={e} />)}
          </ul>
        </Panel>
      </div>
    </div>
  );
}
