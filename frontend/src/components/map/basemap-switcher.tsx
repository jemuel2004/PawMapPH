"use client";

import { Popover } from "radix-ui";
import { Layers2 } from "lucide-react";
import { useState } from "react";
import { cn } from "@/utils";
import { BASEMAPS, IMAGERY_THUMB, type BasemapId } from "./basemaps";

/** A small preview of each map type (real imagery for the satellite views). */
function Thumb({ id }: { id: BasemapId }) {
  const base = "relative block size-full overflow-hidden rounded-md";
  if (id === "satellite" || id === "hybrid") {
    return (
      <span className={base}>
        {/* eslint-disable-next-line @next/next/no-img-element -- a single remote map tile */}
        <img src={IMAGERY_THUMB} alt="" className="size-full object-cover" loading="lazy" />
        {id === "hybrid" && (
          <span className="absolute inset-0 [background:linear-gradient(115deg,transparent_46%,#f8d36a_46%,#f8d36a_50%,transparent_50%),linear-gradient(20deg,transparent_60%,#fff_60%,#fff_63%,transparent_63%)] opacity-90" />
        )}
      </span>
    );
  }
  const looks: Record<string, string> = {
    default:
      "[background:linear-gradient(115deg,transparent_45%,var(--surface)_45%,var(--surface)_50%,transparent_50%),linear-gradient(25deg,transparent_62%,var(--surface)_62%,var(--surface)_65%,transparent_65%),var(--surface-sunken)]",
    streets:
      "[background:linear-gradient(115deg,transparent_44%,#f6c95c_44%,#f6c95c_50%,transparent_50%),linear-gradient(25deg,transparent_60%,#fff_60%,#fff_64%,transparent_64%),radial-gradient(circle_at_22%_30%,#bfe3b4_0_18%,transparent_19%),#f3eee4]",
    terrain:
      "[background:radial-gradient(circle_at_30%_35%,#c8b48e_0_14%,transparent_32%),radial-gradient(circle_at_70%_65%,#a99671_0_12%,transparent_30%),linear-gradient(135deg,#dfe8cf,#c5d6ad_45%,#b9c79b)]",
    "3d": "[background:linear-gradient(to_bottom,#a8cbe8_0_35%,transparent_35%),linear-gradient(160deg,#cfdcb8,#a9b98a)]",
  };
  return (
    <span className={cn(base, looks[id])}>
      {id === "3d" && (
        <span className="absolute bottom-1.5 left-1/2 flex -translate-x-1/2 items-end gap-0.5" aria-hidden>
          <span className="h-4 w-2.5 rounded-[2px] bg-white/85 shadow-sm" />
          <span className="h-6 w-3 rounded-[2px] bg-white shadow-sm" />
          <span className="h-3 w-2.5 rounded-[2px] bg-white/80 shadow-sm" />
        </span>
      )}
    </span>
  );
}

/** Floating map-type picker: Map, Streets, Satellite, Hybrid, Terrain and (where allowed) 3D. */
export function BasemapSwitcher({ value, onChange, allow3d, className }: { value: BasemapId; onChange: (id: BasemapId) => void; allow3d: boolean; className?: string }) {
  const [open, setOpen] = useState(false);
  const options = BASEMAPS.filter((b) => allow3d || b.id !== "3d");
  const current = BASEMAPS.find((b) => b.id === value) ?? BASEMAPS[0];
  return (
    <Popover.Root open={open} onOpenChange={setOpen}>
      <Popover.Trigger
        className={cn(
          "group flex items-center gap-2 rounded-xl border border-border bg-surface p-1 pr-2.5 text-xs font-medium shadow-md transition-[box-shadow,transform] hover:shadow-lg active:scale-[0.98]",
          className,
        )}
        aria-label={`Map type: ${current.label}. Change map type`}
      >
        <span className="block size-8 shrink-0">
          <Thumb id={value} />
        </span>
        <span className="flex items-center gap-1">
          <Layers2 className="size-3.5 text-muted-foreground" aria-hidden />
          {current.label}
        </span>
      </Popover.Trigger>
      <Popover.Portal>
        <Popover.Content
          side="top"
          align="end"
          sideOffset={8}
          className="z-50 w-[288px] rounded-xl border border-border bg-surface p-3 shadow-lg data-[state=open]:animate-scale-in"
        >
          <p className="mb-2 text-xs font-semibold uppercase tracking-wide text-subtle-foreground">Map type</p>
          <div className="grid grid-cols-3 gap-2" role="radiogroup" aria-label="Map type">
            {options.map((b) => (
              <button
                key={b.id}
                type="button"
                role="radio"
                aria-checked={b.id === value}
                title={b.hint}
                onClick={() => {
                  onChange(b.id);
                  setOpen(false);
                }}
                className={cn(
                  "group/opt flex flex-col items-center gap-1 rounded-lg p-1 text-xs transition-colors hover:bg-surface-muted",
                  b.id === value ? "font-semibold text-primary" : "text-muted-foreground",
                )}
              >
                <span
                  className={cn(
                    "block aspect-square w-full rounded-lg ring-2 transition-all",
                    b.id === value ? "ring-primary" : "ring-transparent group-hover/opt:ring-border-strong",
                  )}
                >
                  <Thumb id={b.id} />
                </span>
                {b.label}
              </button>
            ))}
          </div>
        </Popover.Content>
      </Popover.Portal>
    </Popover.Root>
  );
}
