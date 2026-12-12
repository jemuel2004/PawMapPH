"use client";

import { motion } from "motion/react";
import { useEffect, useId, useRef, type ReactNode } from "react";
import { cn } from "@/utils";
import { formatNumber } from "@pawmap/shared/format";

export type Segment<T extends string = string> = { value: T; label: string; icon?: ReactNode; count?: number };

/** One choice out of a few that applies at once; the highlight slides to the picked one. */
export function Segmented<T extends string>({
  label,
  value,
  options,
  onChange,
  fill = false,
  disabled = false,
  className,
}: {
  /** Names the group for screen readers. */
  label: string;
  value: T;
  options: readonly Segment<T>[];
  onChange: (value: T) => void;
  /** Share the full width equally, instead of each choice being as wide as its text. */
  fill?: boolean;
  disabled?: boolean;
  className?: string;
}) {
  const pill = useId();
  const row = useRef<HTMLDivElement>(null);
  // Where the row is wider than a phone, the picked choice is scrolled into view.
  useEffect(() => {
    const picked = row.current?.querySelector<HTMLElement>("[aria-pressed=true]");
    if (picked) row.current!.scrollLeft = picked.offsetLeft - (row.current!.clientWidth - picked.offsetWidth) / 2;
  }, [value]);
  return (
    <motion.div ref={row} layoutScroll role="group" aria-label={label} className={cn("edge-fade relative max-w-full overflow-x-auto", className)}>
      <div className={cn("gap-1 rounded-xl border border-border bg-surface-muted p-1", fill ? "flex" : "flex w-max")}>
        {options.map((o) => {
          const picked = o.value === value;
          return (
            <button
              key={o.value}
              type="button"
              aria-pressed={picked}
              disabled={disabled}
              onClick={() => onChange(o.value)}
              className={cn(
                "relative flex h-9 shrink-0 items-center justify-center gap-2 rounded-lg text-sm font-medium transition-colors duration-150 focus-visible:outline-offset-0 disabled:opacity-70 [&_svg]:size-4",
                fill ? "flex-1 px-2" : "px-3.5",
                picked ? "text-foreground" : "text-muted-foreground hover:text-foreground",
              )}
            >
              {picked && (
                <motion.span
                  layoutId={pill}
                  className="absolute inset-0 rounded-lg bg-surface shadow-sm ring-1 ring-border"
                  transition={{ type: "spring", stiffness: 480, damping: 38 }}
                />
              )}
              {o.icon && <span className="relative" aria-hidden>{o.icon}</span>}
              <span className="relative">{o.label}</span>
              {o.count !== undefined && (
                <span
                  className={cn(
                    "tabular relative rounded-full px-1.5 text-2xs font-semibold leading-5 transition-colors duration-150",
                    picked ? "bg-primary-soft text-primary-soft-foreground" : "bg-surface-sunken text-muted-foreground",
                  )}
                >
                  {formatNumber(o.count)}
                </span>
              )}
            </button>
          );
        })}
      </div>
    </motion.div>
  );
}
