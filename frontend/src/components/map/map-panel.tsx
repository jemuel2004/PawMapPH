"use client";

import type { Map as MapLibre } from "maplibre-gl";
import { ChevronLeft, ChevronUp, X } from "lucide-react";
import { useEffect, useLayoutEffect, useRef, useState, type ComponentProps, type ReactNode } from "react";
import { cn } from "@/utils";

/**
 * The card for a chosen place, directions or places nearby. It floats beside the map on wide
 * screens and sits along its bottom edge on phones, low enough to leave the map in view; a
 * longer one can be raised.
 */
export function MapPanel({
  label,
  title,
  subtitle,
  onClose,
  onBack,
  children,
}: {
  /** What a screen reader calls the card. */
  label: string;
  title: ReactNode;
  subtitle?: ReactNode;
  onClose: () => void;
  onBack?: () => void;
  children: ReactNode;
}) {
  const root = useRef<HTMLElement>(null);
  const body = useRef<HTMLDivElement>(null);
  const [tall, setTall] = useState(false);
  const [clipped, setClipped] = useState(false);

  // Keyboard users land on the card when it opens, and go back to where they were when it closes.
  useLayoutEffect(() => {
    const el = root.current!;
    const before = document.activeElement;
    el.focus({ preventScroll: true });
    return () => {
      if (el.contains(document.activeElement) && before instanceof HTMLElement) before.focus({ preventScroll: true });
    };
  }, []);

  // What had the focus can go away with the content around it (a button that turns into a list);
  // the card takes it back, so the keyboard doesn't start again from the top of the page.
  const focused = useRef(false);
  useLayoutEffect(() => {
    if (focused.current && document.activeElement === document.body) root.current!.focus({ preventScroll: true });
  });

  useEffect(() => {
    const el = body.current!;
    const watch = new ResizeObserver(() => setClipped(el.scrollHeight > el.clientHeight + 1));
    watch.observe(el);
    watch.observe(el.firstElementChild!);
    return () => watch.disconnect();
  }, []);

  return (
    <section
      ref={root}
      tabIndex={-1}
      aria-label={label}
      data-map-panel
      onFocus={() => (focused.current = true)}
      onBlur={(e) => (focused.current = e.currentTarget.contains(e.relatedTarget))}
      className={cn(
        "absolute inset-x-0 bottom-0 z-10 flex animate-fade-up flex-col overflow-hidden rounded-t-2xl border-t border-border bg-surface shadow-lg outline-none",
        tall ? "max-h-[calc(100%-4.5rem)]" : "max-h-[50%]",
        "sm:inset-x-auto sm:bottom-8 sm:left-3 sm:max-h-[calc(100%-6.5rem)] sm:w-[360px] sm:rounded-xl sm:border",
      )}
    >
      <header className="flex shrink-0 items-start gap-0.5 border-b border-border py-1.5 pl-4 pr-1.5">
        {onBack && <PanelButton label="Back to the list" onClick={onBack} className="-ml-2.5"><ChevronLeft /></PanelButton>}
        <div className="min-w-0 flex-1 py-1.5">
          <h2 className="text-sm font-semibold leading-snug">{title}</h2>
          {subtitle && <div className="mt-0.5 text-xs text-muted-foreground">{subtitle}</div>}
        </div>
        {(clipped || tall) && (
          <PanelButton label={tall ? "Show less" : "Show more"} aria-expanded={tall} onClick={() => setTall((t) => !t)} className="sm:hidden">
            <ChevronUp className={cn("transition-transform duration-200", tall && "rotate-180")} />
          </PanelButton>
        )}
        <PanelButton label="Close" onClick={onClose}><X /></PanelButton>
      </header>
      <div ref={body} className="min-h-0 overflow-y-auto overscroll-contain">
        <div className="px-4 py-3">{children}</div>
      </div>
    </section>
  );
}

function PanelButton({ label, className, ...props }: ComponentProps<"button"> & { label: string }) {
  return (
    <button
      type="button"
      aria-label={label}
      className={cn("inline-flex size-10 shrink-0 items-center justify-center rounded-lg text-muted-foreground transition-colors hover:bg-surface-muted hover:text-foreground sm:size-9 [&_svg]:size-4.5", className)}
      {...props}
    />
  );
}

/** The map's edges that the search bar and an open card cover, as padding for camera moves. */
export function coveredEdges(map: MapLibre) {
  const container = map.getContainer();
  const box = container.getBoundingClientRect();
  const card = container.closest("[data-explore-map]")?.querySelector("[data-map-panel]")?.getBoundingClientRect();
  const padding = { top: 88, right: 64, bottom: 48, left: 32 };
  if (card && card.width > box.width * 0.75) padding.bottom += box.bottom - card.top;
  else if (card) padding.left += card.right - box.left;
  return padding;
}
