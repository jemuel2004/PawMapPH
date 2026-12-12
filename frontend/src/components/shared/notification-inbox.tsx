import Link from "next/link";
import { BellOff } from "lucide-react";
import { formatDateTime, formatRelative } from "@pawmap/shared/format";
import { cn } from "@/utils";
import { api } from "@/services/api-client";
import { InboxActions } from "./notification-inbox-actions";
import { EmptyState } from "@/components/ui/layout-bits";

type Inbox = {
  rows: { id: number; title: string; body: string | null; link: string | null; read_at: Date | null; created_at: Date }[];
  total: number;
  unread: number;
  pages: number;
};

/** Full list of the signed-in user's notifications, newest first, with paging. */
export async function NotificationInbox({ page = 1, basePath }: { page?: number; basePath: string }) {
  const { rows, total, unread, pages } = await api<Inbox>(`/api/notifications/inbox?page=${page}`);

  return (
    <div>
      {total > 0 && (
        <div className="mb-3 flex flex-wrap items-center justify-between gap-2">
          <p className="text-sm text-muted-foreground">
            {unread ? `${unread} unread of ${total}` : `${total} ${total === 1 ? "notification" : "notifications"}, all read`}
          </p>
          <InboxActions hasUnread={unread > 0} hasRead={total - unread > 0} />
        </div>
      )}
      {rows.length === 0 ? (
        <div className="rounded-xl border border-border bg-surface">
          <EmptyState icon={<BellOff />} title="No notifications yet" description="Updates about your reports, cases and applications will appear here." />
        </div>
      ) : (
        <ul className="divide-y divide-border overflow-hidden rounded-xl border border-border bg-surface">
          {rows.map((n) => {
            const body = (
              <div className="flex gap-3 px-4 py-3">
                <span className={cn("mt-1.5 size-2 shrink-0 rounded-full", n.read_at ? "bg-transparent" : "bg-accent")} aria-hidden />
                <div className="min-w-0 flex-1">
                  <p className={cn("text-sm", !n.read_at && "font-medium")}>{n.title}{!n.read_at && <span className="sr-only"> (unread)</span>}</p>
                  {n.body && <p className="mt-0.5 text-sm text-muted-foreground">{n.body}</p>}
                </div>
                <time className="shrink-0 text-xs text-subtle-foreground" dateTime={n.created_at.toISOString()} title={formatDateTime(n.created_at)}>
                  {formatRelative(n.created_at)}
                </time>
              </div>
            );
            return <li key={n.id}>{n.link ? <Link href={n.link} className="block hover:bg-surface-muted">{body}</Link> : body}</li>;
          })}
        </ul>
      )}
      {pages > 1 && (
        <div className="mt-4 flex items-center justify-between text-sm">
          {page > 1 ? <Link className="text-primary hover:underline" href={`${basePath}?page=${page - 1}`}>← Newer</Link> : <span />}
          <span className="text-muted-foreground">Page {page} of {pages}</span>
          {page < pages ? <Link className="text-primary hover:underline" href={`${basePath}?page=${page + 1}`}>Older →</Link> : <span />}
        </div>
      )}
    </div>
  );
}
