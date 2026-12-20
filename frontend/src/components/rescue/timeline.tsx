import { Lock } from "lucide-react";
import { RescueStatusBadge } from "@/components/shared/status";
import { ROLE_LABELS } from "@pawmap/shared/constants";
import { formatDateTime, formatRelative } from "@pawmap/shared/format";
import type { TimelineEntry } from "@pawmap/shared/types";
import { cn, labelOf } from "@/utils";

function authorLabel(e: TimelineEntry, viewerId: string, viewer: "reporter" | "staff") {
  if (e.author_id === viewerId) return "You";
  if (!e.author_name) return "AniMap PH";
  if (viewer === "reporter") {
    // Reporters see a role and first name, not staff contact details.
    if (e.author_role === "admin" || e.author_role === "staff") return "AniMap PH team";
    if (e.author_role === "rescuer") return `Rescuer ${e.author_name.split(" ")[0]}`;
    return e.author_name.split(" ")[0];
  }
  return `${e.author_name}${e.author_role ? ` · ${labelOf(ROLE_LABELS, e.author_role)}` : ""}`;
}

export function RescueTimeline({ entries, viewerId, viewer }: { entries: TimelineEntry[]; viewerId: string; viewer: "reporter" | "staff" }) {
  if (!entries.length) return <p className="text-sm text-muted-foreground">No updates yet.</p>;
  return (
    <ol className="relative space-y-5 border-l border-border pl-5">
      {entries.map((e) => (
        <li key={e.id} className="relative">
          <span
            className={cn(
              "absolute -left-[25px] top-1.5 size-2.5 rounded-full ring-4 ring-surface",
              e.kind === "outcome" ? "bg-success" : e.kind === "note" ? "bg-border-strong" : "bg-primary",
            )}
            aria-hidden
          />
          <div className="flex flex-wrap items-center gap-x-2 gap-y-1 text-sm">
            <span className="font-medium">{authorLabel(e, viewerId, viewer)}</span>
            {e.status_to && e.kind !== "note" && (
              <>
                <span className="text-muted-foreground">{e.kind === "created" ? "submitted the report" : "changed status to"}</span>
                {e.kind !== "created" && <RescueStatusBadge value={e.status_to} />}
              </>
            )}
            {e.kind === "note" && <span className="text-muted-foreground">added a note</span>}
            {e.is_internal && (
              <span className="inline-flex items-center gap-1 rounded bg-surface-muted px-1.5 py-0.5 text-2xs text-muted-foreground">
                <Lock className="size-3" /> Internal
              </span>
            )}
          </div>
          {e.body && e.kind !== "created" && <p className="mt-1 whitespace-pre-line text-sm text-foreground/90">{e.body}</p>}
          {e.photos.length > 0 && (
            <div className="mt-2 flex flex-wrap gap-2">
              {e.photos.map((p) => (
                <a key={p} href={`/api/files/${p}`} target="_blank" rel="noreferrer" className="block overflow-hidden rounded-md border border-border">
                  {/* eslint-disable-next-line @next/next/no-img-element */}
                  <img src={`/api/files/${p}`} alt="Case photo" className="size-20 object-cover transition-opacity duration-150 hover:opacity-85" loading="lazy" />
                </a>
              ))}
            </div>
          )}
          <time className="mt-1 block text-xs text-subtle-foreground" dateTime={new Date(e.created_at).toISOString()} title={formatDateTime(e.created_at)}>
            {formatRelative(e.created_at)}
          </time>
        </li>
      ))}
    </ol>
  );
}

const STEPS: { key: string; label: string }[] = [
  { key: "submitted", label: "Submitted" },
  { key: "reviewed", label: "Reviewed" },
  { key: "assigned", label: "Rescuer assigned" },
  { key: "in_progress", label: "Rescue underway" },
  { key: "resolved", label: "Resolved" },
];

function stepIndex(status: string) {
  switch (status) {
    case "pending": return 0;
    case "approved": return 1;
    case "assigned": case "accepted": return 2;
    case "in_progress": return 3;
    case "resolved": case "unable_to_locate": return 4;
    default: return 0;
  }
}

/** Horizontal progress for the reporter; terminal states read as a note instead. */
export function RescueProgress({ status }: { status: string }) {
  if (status === "rejected" || status === "cancelled") return null;
  const current = stepIndex(status);
  const name = (i: number) => (i === 4 && status === "unable_to_locate" ? "Closed" : STEPS[i].label);
  return (
    <div>
      <ol className="grid grid-cols-5 gap-1" aria-label="Report progress">
        {STEPS.map((s, i) => {
          const done = i < current || (i === current && (status === "resolved" || status === "unable_to_locate"));
          const active = i === current && !done;
          return (
            <li key={s.key} className="min-w-0" aria-current={active ? "step" : undefined}>
              <div className={cn("h-1.5 rounded-full", done ? "bg-primary" : active ? "bg-primary/50" : "bg-surface-sunken")} />
              <p className={cn("mt-1.5 truncate text-xs max-sm:sr-only", done || active ? "font-medium text-foreground" : "text-subtle-foreground")}>{name(i)}</p>
            </li>
          );
        })}
      </ol>
      {/* Phones have no room for all the names side by side. */}
      <p className="mt-2 text-sm sm:hidden" aria-hidden><span className="font-medium">{name(current)}</span> <span className="text-muted-foreground">· step {current + 1} of {STEPS.length}</span></p>
    </div>
  );
}
