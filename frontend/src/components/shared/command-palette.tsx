"use client";

import { useRouter } from "next/navigation";
import { Dialog as D } from "radix-ui";
import { ArrowRight, CornerDownLeft, LoaderCircle, Search, SearchX } from "lucide-react";
import { useEffect, useId, useMemo, useRef, useState } from "react";
import type { SearchGroup } from "@pawmap/shared/types";
import { cn } from "@/utils";

export type PalettePage = { label: string; href: string; group?: string; keywords?: string };

type Row = { title: string; subtitle?: string; href: string };
type Section = { label: string; items: Row[] };

const isTyping = (el: EventTarget | null) =>
  el instanceof HTMLElement && (el.isContentEditable || ["INPUT", "TEXTAREA", "SELECT"].includes(el.tagName));

/**
 * Quick search: jump to any page, or find an animal, clinic, shelter, pet or
 * (for staff) a report or user, without leaving the keyboard. Opens from its
 * button in the header, with Ctrl+K (⌘K), or with "/" when not typing.
 */
export function CommandPalette({
  pages,
  placeholder = "Search pages, animals, vets and shelters",
  compact = false,
}: {
  pages: PalettePage[];
  placeholder?: string;
  /** Keep the header button icon-only (where the bar is busy); otherwise it widens on very large screens. */
  compact?: boolean;
}) {
  const router = useRouter();
  const listId = useId();
  const listRef = useRef<HTMLDivElement>(null);
  const [open, setOpen] = useState(false);
  const [q, setQ] = useState("");
  const [active, setActive] = useState(0);
  const [found, setFound] = useState<{ q: string; groups: SearchGroup[] } | null>(null);
  const term = q.trim();

  const change = (next: boolean) => {
    setOpen(next);
    if (next) {
      setQ("");
      setActive(0);
      setFound(null);
    }
  };

  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      const combo = (e.ctrlKey || e.metaKey) && !e.altKey && e.key.toLowerCase() === "k";
      const slash = e.key === "/" && !e.ctrlKey && !e.metaKey && !e.altKey && !isTyping(e.target);
      if (!combo && !slash) return;
      e.preventDefault();
      setOpen((wasOpen) => {
        if (!wasOpen) {
          setQ("");
          setActive(0);
          setFound(null);
        }
        return combo ? !wasOpen : true;
      });
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, []);

  // Records come from the API a moment after typing stops; a newer search cancels the older one.
  useEffect(() => {
    if (!open || term.length < 2) return;
    const ctrl = new AbortController();
    const timer = setTimeout(() => {
      fetch(`/api/search?q=${encodeURIComponent(term)}`, { signal: ctrl.signal })
        .then((r) => (r.ok ? r.json() : { groups: [] }))
        .then((d: { groups: SearchGroup[] }) => setFound({ q: term, groups: d.groups }))
        .catch(() => {});
    }, 180);
    return () => {
      clearTimeout(timer);
      ctrl.abort();
    };
  }, [open, term]);

  const sections = useMemo<Section[]>(() => {
    const words = term.toLowerCase().split(/\s+/).filter(Boolean);
    const matches = pages.filter((p) => {
      const hay = `${p.label} ${p.group ?? ""} ${p.keywords ?? ""}`.toLowerCase();
      return words.every((w) => hay.includes(w));
    });
    const go: Section = {
      label: term ? "Pages" : "Go to",
      items: matches.slice(0, term ? 6 : 9).map((p) => ({ title: p.label, subtitle: p.group, href: p.href })),
    };
    const records = term.length >= 2 && found?.q === term ? found.groups : [];
    return [go, ...records].filter((s) => s.items.length > 0);
  }, [pages, term, found]);

  const rows = sections.flatMap((s) => s.items);
  const searching = term.length >= 2 && found?.q !== term;
  const current = Math.min(active, Math.max(0, rows.length - 1));

  const go = (row: Row | undefined) => {
    if (!row) return;
    setOpen(false);
    router.push(row.href);
  };

  const move = (to: number) => {
    const next = (to + rows.length) % Math.max(1, rows.length);
    setActive(next);
    listRef.current?.querySelector(`[data-index="${next}"]`)?.scrollIntoView({ block: "nearest" });
  };

  // Each section's first row number, so rows are numbered straight through for the arrow keys.
  const starts = sections.map((_, si) => sections.slice(0, si).reduce((n, sec) => n + sec.items.length, 0));
  return (
    <D.Root open={open} onOpenChange={change}>
      <D.Trigger
        className={cn(
          "inline-flex size-10 items-center justify-center gap-2 rounded-lg text-sm text-muted-foreground outline-none transition-[background-color,color,scale] duration-150 hover:bg-surface-muted hover:text-foreground focus-visible:ring-2 focus-visible:ring-focus active:scale-95",
          !compact && "2xl:w-52 2xl:justify-start 2xl:bg-surface 2xl:px-3 2xl:ring-1 2xl:ring-border 2xl:active:scale-100",
        )}
        aria-label="Search (Ctrl+K)"
        title="Search (Ctrl+K)"
      >
        <Search className={cn("size-5 shrink-0", !compact && "2xl:size-[18px]")} />
        {!compact && <span className="hidden flex-1 text-left 2xl:block">Search</span>}
        {!compact && <kbd className="hidden rounded-md bg-surface-muted px-1.5 py-0.5 font-sans text-2xs font-medium text-subtle-foreground 2xl:block">Ctrl K</kbd>}
      </D.Trigger>
      <D.Portal>
        <D.Overlay className="fixed inset-0 z-50 bg-black/45 backdrop-blur-[2px] data-[state=closed]:animate-fade-out data-[state=open]:animate-fade-in" />
        <D.Content
          aria-describedby={undefined}
          className="fixed left-1/2 top-[max(1rem,10vh)] z-50 flex max-h-[min(34rem,calc(100dvh-2rem))] w-[min(40rem,calc(100vw-1.5rem))] -translate-x-1/2 flex-col overflow-hidden rounded-2xl border border-border bg-surface shadow-lg outline-none data-[state=closed]:animate-scale-out data-[state=open]:animate-dropdown-in"
        >
          <D.Title className="sr-only">Search PawMap PH</D.Title>
          <div className="flex items-center gap-3 border-b border-border px-4">
            {searching ? <LoaderCircle className="size-5 shrink-0 animate-spin text-primary" aria-hidden /> : <Search className="size-5 shrink-0 text-subtle-foreground" aria-hidden />}
            <input
              value={q}
              onChange={(e) => {
                setQ(e.target.value);
                setActive(0);
              }}
              onKeyDown={(e) => {
                if (e.key === "ArrowDown") {
                  e.preventDefault();
                  move(current + 1);
                } else if (e.key === "ArrowUp") {
                  e.preventDefault();
                  move(current - 1);
                } else if (e.key === "Enter") {
                  e.preventDefault();
                  go(rows[current]);
                }
              }}
              placeholder={placeholder}
              role="combobox"
              aria-expanded
              aria-controls={listId}
              aria-activedescendant={rows.length ? `${listId}-${current}` : undefined}
              aria-label="Search"
              autoComplete="off"
              spellCheck={false}
              className="h-14 min-w-0 flex-1 bg-transparent text-base outline-none placeholder:text-subtle-foreground"
            />
            <kbd className="hidden rounded-md border border-border bg-surface-muted px-1.5 py-0.5 font-sans text-2xs font-medium text-subtle-foreground sm:block">Esc</kbd>
          </div>

          <div ref={listRef} id={listId} role="listbox" aria-label="Results" className="min-h-0 flex-1 overflow-y-auto p-2">
            {rows.length === 0 ? (
              searching ? (
                <p className="px-3 py-10 text-center text-sm text-muted-foreground">Searching…</p>
              ) : (
                <div className="flex animate-fade-up flex-col items-center px-3 py-10 text-center text-sm text-muted-foreground">
                  <span className="mb-3 flex size-12 items-center justify-center rounded-full bg-surface-muted text-subtle-foreground">
                    <SearchX className="size-5" aria-hidden />
                  </span>
                  Nothing matches “{term}”. Try a different word.
                </div>
              )
            ) : (
              sections.map((section, si) => (
                <div key={section.label} role="group" aria-label={section.label} className="animate-fade-in pb-1">
                  <p className="px-3 pb-1 pt-2.5 text-2xs font-semibold uppercase tracking-wider text-subtle-foreground">{section.label}</p>
                  {section.items.map((row, ri) => {
                    const i = starts[si] + ri;
                    const on = i === current;
                    return (
                      <button
                        key={`${row.href}-${i}`}
                        id={`${listId}-${i}`}
                        data-index={i}
                        type="button"
                        role="option"
                        aria-selected={on}
                        onMouseMove={() => setActive(i)}
                        onClick={() => go(row)}
                        className={cn(
                          "flex w-full items-center gap-3 rounded-xl px-3 py-2.5 text-left transition-colors duration-100",
                          on ? "bg-primary-soft text-primary-soft-foreground" : "text-foreground",
                        )}
                      >
                        <span className="min-w-0 flex-1">
                          <span className="block truncate text-sm font-medium">{row.title}</span>
                          {row.subtitle && <span className={cn("block truncate text-xs", on ? "text-primary-soft-foreground/80" : "text-muted-foreground")}>{row.subtitle}</span>}
                        </span>
                        <ArrowRight className={cn("size-4 shrink-0 transition-[opacity,translate] duration-150", on ? "translate-x-0 opacity-100" : "-translate-x-1 opacity-0")} aria-hidden />
                      </button>
                    );
                  })}
                </div>
              ))
            )}
          </div>

          <div className="hidden items-center gap-4 border-t border-border bg-surface-muted/60 px-4 py-2.5 text-xs text-muted-foreground sm:flex">
            <span className="flex items-center gap-1.5">
              <kbd className="rounded border border-border bg-surface px-1.5 font-sans text-2xs">↑</kbd>
              <kbd className="rounded border border-border bg-surface px-1.5 font-sans text-2xs">↓</kbd>
              to move
            </span>
            <span className="flex items-center gap-1.5">
              <kbd className="flex h-[18px] items-center rounded border border-border bg-surface px-1"><CornerDownLeft className="size-3" /></kbd>
              to open
            </span>
            <span className="ml-auto">Press <kbd className="rounded border border-border bg-surface px-1.5 font-sans text-2xs">/</kbd> anywhere to search</span>
          </div>
        </D.Content>
      </D.Portal>
    </D.Root>
  );
}
