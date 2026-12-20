"use client";

import type { Map as MapLibre } from "maplibre-gl";
import { ChevronLeft, ChevronUp, X } from "lucide-react";
import { useEffect, useLayoutEffect, useRef, useState, type ComponentProps, type ReactNode } from "react";
import { cn } from "@/utils";

/**
 * The card for a chosen place, directions or places nearby. It floats beside the map on wide
 * screens and sits along its bottom edge on phones (behind the tab bar, for which it leaves room),
 * low enough to leave the map in view; a longer one can be raised.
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
        "absolute inset-x-0 bottom-[calc(var(--map-foot,0px)*-1)] z-10 flex animate-fade-up flex-col overflow-hidden rounded-t-2xl border-t border-border bg-surface pb-[calc(var(--map-foot,0px)+0.5rem)] shadow-lg outline-none",
        tall ? "max-h-[calc(100%-4.5rem+var(--map-foot,0px))]" : "max-h-[calc(50%+var(--map-foot,0px)+0.5rem)]",
        "sm:inset-x-auto sm:bottom-8 sm:left-3 sm:max-h-[calc(100%-6.5rem)] sm:w-[360px] sm:rounded-xl sm:border sm:pb-0",
        "low-map:inset-x-auto low-map:bottom-2 low-map:left-2.5 low-map:max-h-[calc(100%-4.25rem)] low-map:w-[340px] low-map:rounded-xl low-map:border low-map:pb-0",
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

/** The map's edges that the toolbar, the controls and an open card cover, as room to keep free in camera moves. */
export function coveredEdges(map: MapLibre) {
  const container = map.getContainer();
  const box = container.getBoundingClientRect();
  const inMap = (part: string) => container.closest("[data-explore-map]")?.querySelector(part)?.getBoundingClientRect();
  const [area, toolbar, card] = [inMap("[data-map-area]") ?? box, inMap("[data-map-toolbar]"), inMap("[data-map-panel]")];
  // A pin stands above its place, so the top needs the most room. On a small map it can't all be spared.
  // Below the area the map goes on behind the tab bar.
  const padding = { top: Math.min((toolbar ? toolbar.bottom - box.top : 0) + 44, box.height * 0.3), right: 60, bottom: 40 + box.bottom - area.bottom, left: 28 };
  if (card && card.width > box.width * 0.75) padding.bottom = 40 + box.bottom - card.top;
  else if (card) padding.left += card.right - box.left;
  return padding;
}
