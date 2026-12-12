"use client";

import { Building2, House, LoaderCircle, MapPin, Search, X } from "lucide-react";
import { useEffect, useId, useRef, useState, type ReactNode } from "react";
import { cn } from "@/utils";
import { formatNumber } from "@pawmap/shared/format";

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
  keepPicked = false,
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
  /** What is chosen, when the caller keeps the choice; shown in place of the search box. */
  selectedLabel?: string | null;
  onClear?: () => void;
  /** Leave the picked item's name in the box, so it stays clear what was found. */
  keepPicked?: boolean;
  className?: string;
  inputClassName?: string;
  emptyText?: string;
  ariaLabel?: string;
}) {
  const id = useId();
  const input = useRef<HTMLInputElement>(null);
  const [query, setQuery] = useState("");
  const [picked, setPicked] = useState("");
  const [open, setOpen] = useState(false);
  const [active, setActive] = useState(0);
  // The latest answer, tagged with the search it belongs to. Loading means the
  // current search has no answer yet; short searches show nothing.
  const [answer, setAnswer] = useState<{ q: string; items: T[]; failed: boolean } | null>(null);
  const q = query.trim();
  const searching = q.length >= 2 && query !== picked;
  const loading = searching && answer?.q !== q;
  const failed = searching && answer?.q === q && answer.failed;
  // The previous results stay while the next ones load.
  const items = searching && answer && !failed ? answer.items : [];

  const pick = (item: T) => {
    const name = keepPicked ? itemLabel(item) : "";
    setPicked(name);
    setQuery(name);
    setOpen(false);
    onSelect(item);
    // On a touch screen the keyboard would go on covering what was found.
    if (window.matchMedia("(pointer: coarse)").matches) input.current?.blur();
  };
  // Enter pressed before the results arrived picks the first one when they do.
  const pickFirst = useRef(false);
  const latest = useRef({ fetchItems, pick });
  useEffect(() => {
    latest.current = { fetchItems, pick };
  });

  useEffect(() => {
    if (!searching) return;
    let alive = true;
    const timer = setTimeout(async () => {
      const result = await latest.current.fetchItems(q).catch(() => null);
      if (!alive) return;
      setAnswer({ q, items: result ?? [], failed: !result });
      setActive(0);
      if (pickFirst.current && result?.length) latest.current.pick(result[0]);
      pickFirst.current = false;
    }, 250);
    return () => {
      alive = false;
      pickFirst.current = false;
      clearTimeout(timer);
    };
  }, [q, searching]);

  if (selectedLabel) {
    return (
      <div className={cn("flex h-10 items-center gap-2 rounded-lg border border-border-strong bg-primary-soft pl-3 pr-1 text-sm", className)}>
        <span className="min-w-0 flex-1 truncate text-primary-soft-foreground">{selectedLabel}</span>
        <ClearButton label="Clear selection" className="text-primary-soft-foreground" onClick={() => onClear?.()} />
      </div>
    );
  }

  const showList = open && searching;
  const popup = "absolute inset-x-0 top-full z-30 mt-1 origin-top animate-dropdown-in rounded-xl border border-border bg-surface shadow-lg";
  return (
    <div className={cn("relative", className)}>
      <Search className="pointer-events-none absolute left-3 top-1/2 size-4 -translate-y-1/2 text-subtle-foreground" aria-hidden />
      <input
        ref={input}
        role="combobox"
        aria-expanded={showList && items.length > 0}
        aria-controls={`${id}-list`}
        aria-autocomplete="list"
        aria-label={ariaLabel ?? placeholder}
        aria-activedescendant={showList && items[active] ? `${id}-opt-${active}` : undefined}
        inputMode="search"
        enterKeyHint="search"
        autoComplete="off"
        autoCorrect="off"
        spellCheck={false}
        value={query}
        placeholder={placeholder}
        onChange={(e) => {
          setQuery(e.target.value);
          setOpen(true);
        }}
        onFocus={(e) => {
          setOpen(true);
          // A kept name is there to be replaced.
          if (query && query === picked) e.currentTarget.select();
        }}
        onBlur={() => setTimeout(() => setOpen(false), 150)}
        onKeyDown={(e) => {
          if (e.key === "ArrowDown") {
            e.preventDefault();
            setOpen(true);
            setActive((a) => Math.min(a + 1, Math.max(items.length - 1, 0)));
          } else if (e.key === "ArrowUp") {
            e.preventDefault();
            setActive((a) => Math.max(a - 1, 0));
          } else if (e.key === "Enter") {
            // Never submits the form around the search box.
            e.preventDefault();
            if (loading) pickFirst.current = true;
            else if (showList && items[active]) pick(items[active]);
          } else if (e.key === "Escape" && showList) {
            e.preventDefault();
            setOpen(false);
          }
        }}
        className={cn(
          "h-10 w-full rounded-lg border border-border-strong bg-surface pl-9 pr-10 text-sm shadow-xs placeholder:text-subtle-foreground focus:border-focus focus:outline-none focus:ring-3 focus:ring-[color-mix(in_srgb,var(--focus)_20%,transparent)]",
          inputClassName,
        )}
      />
      {loading ? (
        <LoaderCircle className="absolute right-3 top-1/2 size-4 -translate-y-1/2 animate-spin text-subtle-foreground" aria-hidden />
      ) : (
        query && (
          <ClearButton
            label="Clear search"
            className="absolute right-1 top-1/2 -translate-y-1/2 text-subtle-foreground"
            onClick={() => {
              setQuery("");
              setPicked("");
              input.current?.focus();
            }}
          />
        )
      )}
      {showList &&
        (items.length ? (
          <ul id={`${id}-list`} role="listbox" aria-label="Results" className={cn(popup, "max-h-[min(18rem,40dvh)] overflow-y-auto overscroll-contain p-1")}>
            {items.map((item, i) => (
              <li
                key={itemKey(item)}
                id={`${id}-opt-${i}`}
                role="option"
                aria-selected={i === active}
                aria-label={itemLabel(item)}
                onMouseDown={(e) => e.preventDefault()}
                onClick={() => pick(item)}
                onMouseEnter={() => setActive(i)}
                className={cn("cursor-pointer rounded-md px-2.5 py-2 text-sm", i === active && "bg-surface-muted")}
              >
                {renderItem(item)}
              </li>
            ))}
          </ul>
        ) : (
          <p role="status" className={cn(popup, "px-3.5 py-2.5 text-sm", failed ? "text-danger-foreground" : "text-muted-foreground")}>
            {failed ? "Search failed. Check your connection." : loading ? "Searching…" : emptyText}
          </p>
        ))}
    </div>
  );
}

function ClearButton({ label, className, onClick }: { label: string; className?: string; onClick: () => void }) {
  return (
    <button type="button" aria-label={label} onClick={onClick} className={cn("inline-flex size-8 items-center justify-center rounded-md hover:bg-surface-muted hover:text-foreground", className)}>
      <X className="size-4" aria-hidden />
    </button>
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
          <span className="tabular shrink-0 text-xs text-subtle-foreground">{formatNumber(s.observation_count)}</span>
        </span>
      )}
    />
  );
}

/** Barangays and towns come from PawMap's own data; "place" hits (streets, landmarks) from OpenStreetMap. */
export type PlaceHit = { kind: "city" | "barangay" | "place"; code: string; name: string; parent: string; lng: number; lat: number; type?: string };

const PLACE_ICONS = { city: Building2, barangay: House, place: MapPin };

export function PlaceSearch({ placeholder = "Search a place or street", ...props }: {
  onSelect: (p: PlaceHit) => void;
  keepPicked?: boolean;
  className?: string;
  inputClassName?: string;
  placeholder?: string;
}) {
  return (
    <AsyncCombobox<PlaceHit>
      fetchItems={async (q) => {
        const res = await fetch(`/api/geo?op=search&q=${encodeURIComponent(q)}`);
        if (!res.ok) throw new Error();
        // A place without coordinates couldn't be shown on the map, so it isn't offered.
        return ((await res.json()) as PlaceHit[]).filter((p) => Number.isFinite(p.lat) && Number.isFinite(p.lng));
      }}
      itemKey={(p) => `${p.kind}-${p.code}`}
      itemLabel={(p) => `${p.name}, ${p.parent}`}
      placeholder={placeholder}
      emptyText="No places found"
      renderItem={(p) => {
        const Icon = PLACE_ICONS[p.kind];
        return (
          <span className="flex items-center gap-2.5">
            <Icon className="size-4 shrink-0 text-subtle-foreground" aria-hidden />
            <span className="min-w-0">
              <span className="block truncate">{p.kind === "barangay" ? `Brgy. ${p.name}` : p.name}</span>
              <span className="block truncate text-xs text-muted-foreground">
                {p.kind === "place" && p.type ? `${p.type.charAt(0).toUpperCase()}${p.type.slice(1)} · ` : ""}
                {p.parent}
              </span>
            </span>
          </span>
        );
      }}
      {...props}
    />
  );
}
