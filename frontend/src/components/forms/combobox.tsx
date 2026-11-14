"use client";

import { LoaderCircle, Search, X } from "lucide-react";
import { useEffect, useId, useRef, useState, type ReactNode } from "react";
import { cn } from "@/utils";

/**
 * Accessible async search box: type to search, arrow keys to move, Enter to
 * pick, Escape to close. Used for species and place search.
 */
export function AsyncCombobox<T>({
  fetchItems,
  renderItem,
  itemKey,
  itemLabel,
  onSelect,
  placeholder,
  selectedLabel,
  onClear,
  className,
  inputClassName,
  emptyText = "No matches",
  ariaLabel,
}: {
  fetchItems: (q: string) => Promise<T[]>;
  renderItem: (item: T) => ReactNode;
  itemKey: (item: T) => string | number;
  itemLabel: (item: T) => string;
  onSelect: (item: T) => void;
  placeholder: string;
  selectedLabel?: string | null;
  onClear?: () => void;
  className?: string;
  inputClassName?: string;
  emptyText?: string;
  ariaLabel?: string;
}) {
  const id = useId();
  const [query, setQuery] = useState("");
  const [open, setOpen] = useState(false);
  const [active, setActive] = useState(0);
  // The latest answer, tagged with the search it belongs to. Loading means the
  // current search has no answer yet; short searches show nothing.
  const [answer, setAnswer] = useState<{ q: string; items: T[]; failed: boolean } | null>(null);
  const timer = useRef<ReturnType<typeof setTimeout> | null>(null);
  const seq = useRef(0);
  const q = query.trim();
  const searching = q.length >= 2;
  const items = searching && answer ? answer.items : [];
  const loading = searching && answer?.q !== q;
  const failed = searching && answer?.q === q && answer.failed;

  useEffect(() => {
    if (timer.current) clearTimeout(timer.current);
    if (!searching) return;
    timer.current = setTimeout(async () => {
      const mine = ++seq.current;
      try {
        const result = await fetchItems(q);
        if (mine === seq.current) {
          setAnswer({ q, items: result, failed: false });
          setActive(0);
        }
      } catch {
        if (mine === seq.current) setAnswer((prev) => ({ q, items: prev?.items ?? [], failed: true }));
      }
    }, 250);
    // fetchItems is stable for each caller
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [q, searching]);

  const pick = (item: T) => {
    onSelect(item);
    setQuery("");
    setOpen(false);
  };

  if (selectedLabel) {
    return (
      <div className={cn("flex h-9 items-center gap-2 rounded-md border border-border-strong bg-primary-soft px-2.5 text-sm", className)}>
        <span className="min-w-0 flex-1 truncate text-primary-soft-foreground">{selectedLabel}</span>
        <button type="button" onClick={onClear} className="rounded p-0.5 text-primary-soft-foreground hover:bg-surface/60" aria-label="Clear selection">
          <X className="size-4" />
        </button>
      </div>
    );
  }

  const showList = open && query.trim().length >= 2;
  return (
    <div className={cn("relative", className)}>
      <Search className="pointer-events-none absolute left-2.5 top-1/2 size-4 -translate-y-1/2 text-subtle-foreground" aria-hidden />
      <input
        role="combobox"
        aria-expanded={showList}
        aria-controls={`${id}-list`}
        aria-autocomplete="list"
        aria-label={ariaLabel ?? placeholder}
        aria-activedescendant={showList && items[active] ? `${id}-opt-${active}` : undefined}
        value={query}
        placeholder={placeholder}
        onChange={(e) => {
          setQuery(e.target.value);
          setOpen(true);
        }}
        onFocus={() => setOpen(true)}
        onBlur={() => setTimeout(() => setOpen(false), 150)}
        onKeyDown={(e) => {
          if (e.key === "ArrowDown") {
            e.preventDefault();
            setActive((a) => Math.min(a + 1, items.length - 1));
          } else if (e.key === "ArrowUp") {
            e.preventDefault();
            setActive((a) => Math.max(a - 1, 0));
          } else if (e.key === "Enter" && showList && items[active]) {
            e.preventDefault();
            pick(items[active]);
          } else if (e.key === "Escape") {
            setOpen(false);
          }
        }}
        className={cn(
          "h-9 w-full rounded-md border border-border-strong bg-surface pl-8.5 pr-8 text-sm shadow-xs placeholder:text-subtle-foreground focus:border-focus focus:outline-none focus:ring-3 focus:ring-[color-mix(in_srgb,var(--focus)_20%,transparent)]",
          inputClassName,
        )}
      />
      {loading && <LoaderCircle className="absolute right-2.5 top-1/2 size-4 -translate-y-1/2 animate-spin text-subtle-foreground" aria-hidden />}
      {showList && (
        <ul
          id={`${id}-list`}
          role="listbox"
          className="absolute inset-x-0 top-full z-30 mt-1 max-h-72 origin-top animate-dropdown-in overflow-y-auto rounded-xl border border-border bg-surface p-1 shadow-lg"
        >
          {failed ? (
            <li className="px-3 py-2 text-sm text-danger-foreground">Search failed. Check your connection.</li>
          ) : items.length === 0 && !loading ? (
            <li className="px-3 py-2 text-sm text-muted-foreground">{emptyText}</li>
          ) : (
            items.map((item, i) => (
              <li
                key={itemKey(item)}
                id={`${id}-opt-${i}`}
                role="option"
                aria-selected={i === active}
                aria-label={itemLabel(item)}
                onMouseDown={(e) => e.preventDefault()}
                onClick={() => pick(item)}
                onMouseEnter={() => setActive(i)}
                className={cn("cursor-pointer rounded-md px-2.5 py-1.5 text-sm", i === active && "bg-surface-muted")}
              >
                {renderItem(item)}
              </li>
            ))
          )}
        </ul>
      )}
    </div>
  );
}

export type SpeciesHit = {
  id: number;
  slug: string;
  scientific_name: string;
  common_name: string | null;
  iucn_status: string | null;
  observation_count: number;
};

export async function searchSpecies(q: string): Promise<SpeciesHit[]> {
  const res = await fetch(`/api/species/search?q=${encodeURIComponent(q)}`);
  if (!res.ok) throw new Error("search failed");
  return res.json();
}

export function SpeciesSearch({
  onSelect,
  selected,
  onClear,
  placeholder = "Search species",
  className,
}: {
  onSelect: (s: SpeciesHit) => void;
  selected?: string | null;
  onClear?: () => void;
  placeholder?: string;
  className?: string;
}) {
  return (
    <AsyncCombobox<SpeciesHit>
      fetchItems={searchSpecies}
      itemKey={(s) => s.id}
      itemLabel={(s) => s.common_name ?? s.scientific_name}
      onSelect={onSelect}
      selectedLabel={selected}
      onClear={onClear}
      placeholder={placeholder}
      className={className}
      emptyText="No species found"
      renderItem={(s) => (
        <span className="flex items-baseline justify-between gap-3">
          <span className="min-w-0">
            <span className="block truncate">{s.common_name ?? <i>{s.scientific_name}</i>}</span>
            {s.common_name && <span className="block truncate text-xs italic text-muted-foreground">{s.scientific_name}</span>}
          </span>
          <span className="tabular shrink-0 text-xs text-subtle-foreground">{s.observation_count.toLocaleString()}</span>
        </span>
      )}
    />
  );
}

/** Barangays and towns come from PawMap's own data; "place" hits (streets, landmarks) from OpenStreetMap. */
export type PlaceHit = { kind: "city" | "barangay" | "place"; code: string; name: string; parent: string; lng: number; lat: number; type?: string };

export function PlaceSearch({ onSelect, className, placeholder = "Search a place, street or barangay" }: { onSelect: (p: PlaceHit) => void; className?: string; placeholder?: string }) {
  return (
    <AsyncCombobox<PlaceHit>
      fetchItems={async (q) => {
        const res = await fetch(`/api/geo?op=search&q=${encodeURIComponent(q)}`);
        if (!res.ok) throw new Error();
        return res.json();
      }}
      itemKey={(p) => `${p.kind}-${p.code}`}
      itemLabel={(p) => `${p.name}, ${p.parent}`}
      onSelect={onSelect}
      placeholder={placeholder}
      className={className}
      inputClassName="shadow-md"
      emptyText="No places found"
      renderItem={(p) => (
        <span className="block">
          <span className="block truncate">{p.kind === "barangay" ? `Brgy. ${p.name}` : p.name}</span>
          <span className="block truncate text-xs text-muted-foreground">
            {p.kind === "place" && p.type ? `${p.type.charAt(0).toUpperCase()}${p.type.slice(1)} · ` : ""}
            {p.parent}
          </span>
        </span>
      )}
    />
  );
}
