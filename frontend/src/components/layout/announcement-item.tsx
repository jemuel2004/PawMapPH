"use client";

import { Info, Siren, TriangleAlert, X } from "lucide-react";
import { useEffect, useRef, useState, useSyncExternalStore } from "react";
import { dismissAnnouncement } from "@/actions/notifications";
import { cn } from "@/utils";
import { preferenceStorage } from "@/utils/cookie-consent";

const STYLES = {
  info: { icon: Info, cls: "bg-info-soft text-info-foreground" },
  warning: { icon: TriangleAlert, cls: "bg-warning-soft text-warning-foreground" },
  critical: { icon: Siren, cls: "bg-danger-soft text-danger-foreground" },
} as const;

const noSubscription = () => () => {};

export function AnnouncementItem({ id, title, body, level, signedIn, variant }: {
  id: number;
  title: string;
  body: string;
  level: keyof typeof STYLES;
  signedIn: boolean;
  variant: "site" | "dashboard";
}) {
  const [hidden, setHidden] = useState(false);
  // On phones a long announcement starts at two lines, so it doesn't push the page down; beside a page that fills the screen (the map), at one.
  const text = useRef<HTMLParagraphElement>(null);
  const [whole, setWhole] = useState(false);
  const [clipped, setClipped] = useState(false);
  useEffect(() => {
    const el = text.current;
    if (!el || whole) return;
    const watch = new ResizeObserver(() => setClipped(el.scrollHeight > el.clientHeight + 1));
    watch.observe(el);
    return () => watch.disconnect();
  }, [whole]);
  const key = `pawmap-dismissed-${id}`;
  // Visitors who aren't signed in dismiss announcements in this browser only (across visits with cookie consent).
  const dismissedHere = useSyncExternalStore(
    noSubscription,
    () => {
      try {
        return !signedIn && Boolean(preferenceStorage().getItem(key));
      } catch {
        return false; // storage unavailable: just show it
      }
    },
    () => false,
  );

  if (hidden || dismissedHere) return null;
  const { icon: Icon, cls } = STYLES[level];

  const dismiss = () => {
    setHidden(true);
    if (signedIn) {
      dismissAnnouncement(id).catch(() => setHidden(false));
    } else {
      try {
        preferenceStorage().setItem(key, "1");
      } catch {
        // ignore
      }
    }
  };

  return (
    // On the public site it stands between the header and the page, as wide as the page's content.
    <div role={level === "critical" ? "alert" : "status"} className={cn("animate-fade-up", variant === "site" && "px-4 py-3 sm:px-6 one-screen:py-2")}>
      <div className={cn("flex items-start gap-3 rounded-xl px-4 py-3 text-sm one-screen:py-2", cls, variant === "site" && "mx-auto max-w-[77rem]")}>
        <Icon className="mt-0.5 size-[18px] shrink-0" aria-hidden />
        <div className={cn("min-w-0 flex-1", !whole && "one-screen:flex one-screen:gap-3")}>
          <p ref={text} className={cn("min-w-0", !whole && "max-sm:line-clamp-2 one-screen:line-clamp-1 one-screen:break-all")}>
            <span className="font-semibold">{title}.</span> <span className="opacity-90">{body}</span>
          </p>
          {clipped && !whole && <button type="button" className="tap shrink-0 font-semibold underline underline-offset-2" onClick={() => setWhole(true)}>Read more</button>}
        </div>
        {level !== "critical" && (
          <button onClick={dismiss} className="tap -mr-1.5 -mt-0.5 rounded-md p-1.5 opacity-70 transition-[opacity,background-color] duration-150 hover:bg-black/5 hover:opacity-100" aria-label="Dismiss announcement">
            <X className="size-4" />
          </button>
        )}
      </div>
    </div>
  );
}
