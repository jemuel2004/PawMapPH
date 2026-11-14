"use client";

import Link from "next/link";
import { useRouter } from "next/navigation";
import { Bell, BellOff, CheckCheck } from "lucide-react";
import { useCallback, useEffect, useRef, useState } from "react";
import { Popover, PopoverContent, PopoverTrigger, Tooltip } from "@/components/ui/menu";
import { Skeleton } from "@/components/ui/layout-bits";
import { formatRelative } from "@pawmap/shared/format";
import { toast } from "@/utils/toast";
import { cn } from "@/utils";

type Item = { id: number; title: string; body: string | null; link: string | null; read_at: string | null; created_at: string };

export function NotificationBell({ initialUnread, allHref = "/notifications" }: { initialUnread: number; allHref?: string }) {
  const router = useRouter();
  const [unread, setUnread] = useState(initialUnread);
  const [open, setOpen] = useState(false);
  const [items, setItems] = useState<Item[] | null>(null);
  const [error, setError] = useState(false);
  // Counts arrivals; each one replays the bell's ring.
  const [rings, setRings] = useState(0);
  const shown = useRef(new Set<number>());

  const load = useCallback(async () => {
    setError(false);
    try {
      const res = await fetch("/api/notifications?limit=8", { cache: "no-store" });
      if (!res.ok) throw new Error();
      const data = (await res.json()) as { unread: number; items: Item[] };
      setItems(data.items);
      setUnread(data.unread);
    } catch {
      setError(true);
    }
  }, []);

  // Real-time updates over Server-Sent Events; the browser reconnects on its own.
  useEffect(() => {
    const es = new EventSource("/api/notifications/stream");
    es.addEventListener("notification", (e) => {
      const data = JSON.parse((e as MessageEvent).data) as { items: Item[]; unread: number };
      setUnread(data.unread);
      setRings((n) => n + 1);
      setItems((prev) => (prev ? [...data.items.slice().reverse(), ...prev].slice(0, 8) : prev));
      for (const n of data.items) {
        if (shown.current.has(n.id)) continue;
        shown.current.add(n.id);
        toast.info(n.title, {
          id: `notif-${n.id}`,
          description: n.body ?? undefined,
          action: n.link ? { label: "View", onClick: () => router.push(n.link!) } : undefined,
        });
      }
    });
    return () => es.close();
  }, [router]);

  const markRead = async (body: { ids?: number[]; all?: boolean }) => {
    const prevItems = items;
    const prevUnread = unread;
    // Optimistic: reflect immediately, roll back if the server refuses.
    setItems((list) => list?.map((n) => (body.all || body.ids?.includes(n.id) ? { ...n, read_at: n.read_at ?? new Date().toISOString() } : n)) ?? null);
    setUnread((u) => (body.all ? 0 : Math.max(0, u - (body.ids?.length ?? 0))));
    try {
      const res = await fetch("/api/notifications", { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify(body) });
      if (!res.ok) throw new Error();
      setUnread(((await res.json()) as { unread: number }).unread);
    } catch {
      setItems(prevItems);
      setUnread(prevUnread);
      toast.error("Couldn't update your notifications. Please try again.");
    }
  };

  return (
    <Popover
      open={open}
      onOpenChange={(o) => {
        setOpen(o);
        if (o) load();
      }}
    >
      <Tooltip content="Notifications">
        <PopoverTrigger
          className="group relative inline-flex size-10 items-center justify-center rounded-lg text-muted-foreground transition-[background-color,color,scale] duration-150 hover:bg-surface-muted hover:text-foreground active:scale-95 data-[state=open]:bg-surface-muted data-[state=open]:text-foreground"
          aria-label={unread ? `Notifications, ${unread} unread` : "Notifications"}
        >
          <Bell key={rings} className={cn("size-5 origin-top", rings > 0 ? "animate-ring" : "group-hover:animate-ring")} />
          {unread > 0 && (
            <span key={unread} className="tabular absolute right-1 top-1 flex h-[18px] min-w-[18px] animate-pop items-center justify-center rounded-full bg-accent px-1 text-2xs font-bold leading-none text-accent-foreground ring-2 ring-nav">
              {unread > 99 ? "99+" : unread}
            </span>
          )}
        </PopoverTrigger>
      </Tooltip>
      <PopoverContent align="end" className="w-[min(92vw,380px)] p-0">
        <div className="flex items-center justify-between border-b border-border px-4 py-2.5">
          <p className="text-sm font-semibold">Notifications</p>
          {unread > 0 && (
            <button onClick={() => markRead({ all: true })} className="flex items-center gap-1.5 rounded-md px-2 py-1 text-xs font-medium text-primary transition-colors duration-150 hover:bg-primary-soft">
              <CheckCheck className="size-4" /> Mark all as read
            </button>
          )}
        </div>
        <div className="max-h-[60vh] overflow-y-auto">
          {error ? (
            <div className="px-4 py-8 text-center text-sm text-muted-foreground">
              Couldn&apos;t load notifications.{" "}
              <button onClick={load} className="text-primary underline-offset-2 hover:underline">Try again</button>
            </div>
          ) : items === null ? (
            <div className="space-y-3 p-4">
              {[0, 1, 2].map((i) => (
                <div key={i} className="space-y-1.5">
                  <Skeleton className="h-3.5 w-3/4" />
                  <Skeleton className="h-3 w-1/2" />
                </div>
              ))}
            </div>
          ) : items.length === 0 ? (
            <div className="flex animate-fade-up flex-col items-center px-4 py-10 text-center text-sm text-muted-foreground">
              <span className="mb-3 flex size-12 items-center justify-center rounded-full bg-primary-soft text-primary">
                <BellOff className="size-5" />
              </span>
              You&apos;re all caught up.
            </div>
          ) : (
            <ul className="rows-enter">
              {items.map((n) => (
                <li key={n.id} className="border-b border-border last:border-0">
                  <button
                    onClick={() => {
                      if (!n.read_at) markRead({ ids: [n.id] });
                      setOpen(false);
                      if (n.link) router.push(n.link);
                    }}
                    className="flex w-full gap-3 px-4 py-3 text-left transition-colors hover:bg-surface-muted"
                  >
                    <span className={cn("mt-2 size-2 shrink-0 rounded-full transition-colors duration-300", n.read_at ? "bg-transparent" : "bg-accent")} aria-hidden />
                    <span className="min-w-0 flex-1">
                      <span className={cn("block text-sm leading-snug", !n.read_at && "font-medium")}>{n.title}</span>
                      {n.body && <span className="mt-0.5 line-clamp-2 block text-sm text-muted-foreground">{n.body}</span>}
                      <span className="mt-1 block text-xs text-subtle-foreground">
                        {formatRelative(n.created_at)}
                        {!n.read_at && <span className="sr-only"> (unread)</span>}
                      </span>
                    </span>
                  </button>
                </li>
              ))}
            </ul>
          )}
        </div>
        <Link href={allHref} onClick={() => setOpen(false)} className="block border-t border-border px-4 py-3 text-center text-sm font-medium text-primary transition-colors duration-150 hover:bg-surface-muted">
          View all notifications
        </Link>
      </PopoverContent>
    </Popover>
  );
}
