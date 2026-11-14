"use client";

import { Info, Siren, TriangleAlert, X } from "lucide-react";
import { useState, useSyncExternalStore } from "react";
import { dismissAnnouncement } from "@/actions/notifications";
import { cn } from "@/utils";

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
  const key = `pawmap-dismissed-${id}`;
  // Visitors who aren't signed in dismiss announcements in this browser only.
  const dismissedHere = useSyncExternalStore(
    noSubscription,
    () => {
      try {
        return !signedIn && Boolean(localStorage.getItem(key));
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
        localStorage.setItem(key, "1");
      } catch {
        // ignore
      }
    }
  };

  return (
    // On the public site the banner is a rounded bar that lines up with the floating header.
    <div role={level === "critical" ? "alert" : "status"} className={cn("animate-fade-up", variant === "site" && "px-3 pb-2 sm:px-6")}>
      <div className={cn("flex items-start gap-3 rounded-xl px-4 py-3 text-sm", cls, variant === "site" && "mx-auto max-w-[77rem]")}>
        <Icon className="mt-0.5 size-[18px] shrink-0" aria-hidden />
        <p className="min-w-0 flex-1">
          <span className="font-semibold">{title}.</span> <span className="opacity-90">{body}</span>
        </p>
        {level !== "critical" && (
          <button onClick={dismiss} className="-mr-1.5 -mt-0.5 rounded-md p-1.5 opacity-70 transition-[opacity,background-color] duration-150 hover:bg-black/5 hover:opacity-100" aria-label="Dismiss announcement">
            <X className="size-4" />
          </button>
        )}
      </div>
    </div>
  );
}
