"use client";

import { Popover } from "radix-ui";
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
      "[background:radial-gradient(ellipse_38%_52%_at_34%_36%,#dcebbb_0_70%,#a7cf87_99%,transparent_100%),radial-gradient(ellipse_32%_26%_at_68%_76%,#dcebbb_0_60%,#a7cf87_99%,transparent_100%),linear-gradient(#6fcbd6,#2f7fb8)]",
    streets:
      "[background:linear-gradient(115deg,transparent_44%,#f6c95c_44%,#f6c95c_50%,transparent_50%),linear-gradient(25deg,transparent_60%,#fff_60%,#fff_64%,transparent_64%),radial-gradient(circle_at_22%_30%,#bfe3b4_0_18%,transparent_19%),#f3eee4]",
    terrain:
      "[background:radial-gradient(circle_at_30%_35%,#c8b48e_0_14%,transparent_32%),radial-gradient(circle_at_70%_65%,#a99671_0_12%,transparent_30%),linear-gradient(135deg,#dfe8cf,#c5d6ad_45%,#b9c79b)]",
  };
  return <span className={cn(base, looks[id])} />;
}

/** The map-type picker: a small picture of the type shown, which opens all of them. */
export function BasemapSwitcher({ value, onChange }: { value: BasemapId; onChange: (id: BasemapId) => void }) {
  const [open, setOpen] = useState(false);
  const current = BASEMAPS.find((b) => b.id === value) ?? BASEMAPS[0];
  return (
    <Popover.Root open={open} onOpenChange={setOpen}>
      <Popover.Trigger aria-label={`Map type: ${current.label}. Change map type`} title="Map type" data-map-type className="p-1!">
        <Thumb id={value} />
      </Popover.Trigger>
      {/* Full screen shows only what is inside the element that fills it. */}
      <Popover.Portal container={open ? (document.fullscreenElement as HTMLElement | null) : undefined}>
        <Popover.Content
          side="left"
          align="end"
          sideOffset={10}
          collisionPadding={12}
          className="z-50 w-[min(288px,calc(100vw-24px))] rounded-2xl border border-border bg-surface p-3 shadow-lg data-[state=open]:animate-scale-in"
        >
          <p className="mb-2 text-sm font-semibold">Map type</p>
          <div className="grid grid-cols-3 gap-2" role="group" aria-label="Map type">
            {BASEMAPS.map((b) => (
              <button
                key={b.id}
                type="button"
                aria-pressed={b.id === value}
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
