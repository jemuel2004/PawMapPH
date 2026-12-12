"use client";

import { usePathname, useRouter, useSearchParams } from "next/navigation";
import { ArrowDown, ArrowUp, ArrowUpDown, ChevronLeft, ChevronRight, LoaderCircle, Search, SlidersHorizontal, X } from "lucide-react";
import {
  createContext,
  use,
  useEffect,
  useEffectEvent,
  useOptimistic,
  useRef,
  useState,
  useTransition,
  type ReactNode,
} from "react";
import { Button } from "@/components/ui/button";
import { Select } from "@/components/ui/form-controls";
import { Segmented } from "@/components/ui/segmented";
import { cn } from "@/utils";
import { formatNumber } from "@pawmap/shared/format";

type Ctx = {
  pending: boolean;
  params: URLSearchParams;
  setParams: (updates: Record<string, string | null | undefined>, opts?: { keepPage?: boolean }) => void;
};

const ListContext = createContext<Ctx | null>(null);

/**
 * Owns the URL-driven list state and a transition so the list can dim while loading. The
 * controls show a new choice at once, and a second one made meanwhile builds on it.
 */
export function ListProvider({ children }: { children: ReactNode }) {
  const router = useRouter();
  const pathname = usePathname();
  const [query, showQuery] = useOptimistic(useSearchParams().toString());
  const [pending, startTransition] = useTransition();

  const setParams: Ctx["setParams"] = (updates, opts) => {
    const next = new URLSearchParams(query);
    for (const [k, v] of Object.entries(updates)) {
      if (v === null || v === undefined || v === "") next.delete(k);
      else next.set(k, v);
    }
    if (!opts?.keepPage) next.delete("page");
    const qs = next.toString();
    startTransition(() => {
      showQuery(qs);
      router.replace(qs ? `${pathname}?${qs}` : pathname, { scroll: false });
    });
  };

  return (
    <ListContext value={{ pending, params: new URLSearchParams(query), setParams }}>
      {children}
    </ListContext>
  );
}

export function useList() {
  const ctx = use(ListContext);
  if (!ctx) throw new Error("useList must be used inside <ListProvider>");
  return ctx;
}

/** Keeps the previous results on screen, dimmed but usable, while new ones load. */
export function PendingRegion({ children, className }: { children: ReactNode; className?: string }) {
  const { pending } = useList();
  return (
    <div className={cn("transition-[opacity,filter] duration-200", pending && "opacity-50 saturate-50", className)} aria-busy={pending}>
      {children}
    </div>
  );
}

function SearchInput({ placeholder, className }: { placeholder: string; className?: string }) {
  const { params, setParams, pending } = useList();
  const current = params.get("q") ?? "";
  const [value, setValue] = useState(current);
  const [synced, setSynced] = useState(current);
  const [sent, setSent] = useState(current);
  const timer = useRef<number | undefined>(undefined);
  useEffect(() => () => window.clearTimeout(timer.current), []);

  // Follow the URL when it changes elsewhere (e.g. "Clear filters"), but not when it only catches
  // up with what was typed here: on a slow connection more has been typed since.
  if (synced !== current) {
    setSynced(current);
    if (current !== sent) {
      setSent(current);
      setValue(current);
    }
  }

  const search = (v: string) => {
    window.clearTimeout(timer.current);
    const term = v.trim();
    if (term === sent) return;
    setSent(term);
    setParams({ q: term || null });
  };
  const update = (v: string) => {
    setValue(v);
    window.clearTimeout(timer.current);
    timer.current = window.setTimeout(() => search(v), 350);
  };

  return (
    <div className={cn("relative min-w-40 sm:w-80 sm:flex-none", className)}>
      <input
        type="search"
        value={value}
        onChange={(e) => update(e.target.value)}
        // Before a click somewhere else takes effect, so the search can't undo it afterwards.
        onBlur={() => search(value)}
        onKeyDown={(e) => {
          if (e.key === "Enter") search(value);
          if (e.key === "Escape" && value) {
            e.preventDefault();
            update("");
          }
        }}
        placeholder={placeholder}
        aria-label={placeholder}
        className="peer h-10 w-full rounded-lg border border-border-strong bg-surface pl-10 pr-9 text-sm shadow-xs transition-[border-color,box-shadow] duration-150 placeholder:text-subtle-foreground hover:border-subtle-foreground focus:border-focus focus:outline-none focus:ring-3 focus:ring-[color-mix(in_srgb,var(--focus)_20%,transparent)] [&::-webkit-search-cancel-button]:hidden"
      />
      {/* After the input in the DOM, so the icon can follow its focus (peer). */}
      <Search className="pointer-events-none absolute left-3 top-1/2 size-[18px] -translate-y-1/2 text-subtle-foreground transition-colors duration-150 peer-focus:text-primary" aria-hidden />
      {pending && value ? (
        <LoaderCircle className="absolute right-2.5 top-1/2 size-4 -translate-y-1/2 animate-spin text-subtle-foreground" aria-hidden />
      ) : value ? (
        <button
          type="button"
          onClick={() => update("")}
          className="absolute right-1.5 top-1/2 -translate-y-1/2 animate-scale-in rounded-md p-1.5 text-subtle-foreground transition-colors duration-150 hover:bg-surface-muted hover:text-foreground"
          aria-label="Clear search"
        >
          <X className="size-4" />
        </button>
      ) : null}
    </div>
  );
}

/** Which filters of the surrounding FilterBar are folded away for now. */
const FoldContext = createContext<{ folds: boolean; open: boolean; more: string[] }>({ folds: false, open: true, more: [] });

/** The classes that fold a filter away. `names` are the parameters it sets: one in use stays in sight on wide screens. */
export function useFold(...names: string[]) {
  const { folds, open, more } = use(FoldContext);
  const { params } = useList();
  if (open) return "";
  return cn(folds && "max-sm:hidden", names.every((n) => more.includes(n) && !params.get(n)) && "hidden");
}

export function FilterSelect({
  name,
  label,
  options,
  allLabel = "All",
  className,
}: {
  name: string;
  label: string;
  options: { value: string; label: string }[];
  allLabel?: string;
  className?: string;
}) {
  const { params, setParams } = useList();
  const fold = useFold(name);
  return (
    <Select
      aria-label={label}
      value={params.get(name) ?? ""}
      onChange={(e) => setParams({ [name]: e.target.value || null })}
      className={cn("grow basis-[calc(50%-0.3125rem)] sm:w-44 sm:grow-0 sm:basis-auto", className, fold)}
    >
      <option value="">{`${label}: ${allLabel}`}</option>
      {options.map((o) => (
        <option key={o.value} value={o.value}>
          {o.label}
        </option>
      ))}
    </Select>
  );
}

/** Choices bound to a URL parameter, such as the statuses of a list with how many each holds. */
export function FilterTabs({
  name,
  value,
  options,
  label = "Show",
  className,
}: {
  name: string;
  /** The open tab while the parameter holds something that isn't one of the tabs. */
  value?: string;
  options: { value: string; label: string; count?: number }[];
  label?: string;
  className?: string;
}) {
  const { params, setParams } = useList();
  const asked = params.get(name) ?? "";
  return (
    <Segmented
      label={label}
      value={options.some((o) => o.value === asked) ? asked : (value ?? asked)}
      options={options}
      onChange={(v) => setParams({ [name]: v || null })}
      className={className}
    />
  );
}

/**
 * The search and filters above a list. On phones more than two filters fold behind one button, so
 * the list starts near the top; on wider screens only those named in `more` do.
 */
export function FilterBar({
  search,
  beside,
  children,
  filterKeys = [],
  more = [],
  className,
}: {
  /** What the search looks in, shown inside it: at most 25 letters fit on a phone. Left out when the list has no search. */
  search?: string;
  /** A control that stays next to the search, such as "Near me". */
  beside?: ReactNode;
  children?: ReactNode;
  /** The filters' parameters, which "Clear filters" empties together with the search. */
  filterKeys?: string[];
  more?: string[];
  className?: string;
}) {
  const { params, setParams } = useList();
  const [open, setOpen] = useState(false);
  const chosen = filterKeys.filter((k) => params.get(k)).length;
  const folds = filterKeys.length > 2;
  const toggle = { onClick: () => setOpen((v) => !v), "aria-expanded": open };
  return (
    <FoldContext value={{ folds, open, more }}>
      <div className={cn("mb-5 flex flex-wrap items-center gap-2.5", className)}>
        {/* On phones it has a row of its own, unless only the "Filters" button is next to it and both fit. */}
        {search && <SearchInput placeholder={search} className={folds && !beside ? "flex-1 max-[22rem]:basis-full" : "basis-full"} />}
        {folds && (
          <Button variant="secondary" className="sm:hidden" {...toggle}>
            <SlidersHorizontal /> Filters
            {chosen > 0 && <span className="tabular rounded-full bg-primary px-1.5 text-xs text-primary-foreground">{chosen}<span className="sr-only"> in use</span></span>}
          </Button>
        )}
        {beside}
        {children}
        {more.length > 0 && (
          <Button variant="ghost" size="sm" className="text-muted-foreground max-sm:hidden" {...toggle}>
            <SlidersHorizontal /> {open ? "Fewer filters" : "More filters"}
          </Button>
        )}
        {chosen > 0 && (
          <Button variant="ghost" size="sm" className="text-muted-foreground" onClick={() => setParams(Object.fromEntries(["q", ...filterKeys].map((k) => [k, null])))}>
            <X /> Clear filters
          </Button>
        )}
      </div>
    </FoldContext>
  );
}

/** The line between the filters and the results: what was found, and the order it is in. */
export function ListSummary({ children, sort, defaultSort }: { children: ReactNode; sort?: { value: string; label: string }[]; defaultSort?: string }) {
  const { params, setParams } = useList();
  return (
    <div className="mb-4 flex flex-wrap items-center justify-between gap-x-4 gap-y-2 text-sm text-muted-foreground [&_b]:font-semibold [&_b]:text-foreground">
      <p>{children}</p>
      {sort && (
        <Select aria-label="Sort" value={params.get("sort") ?? ""} onChange={(e) => setParams({ sort: e.target.value || null })} className="w-52">
          <option value="">{defaultSort}</option>
          {sort.map((o) => <option key={o.value} value={o.value}>{o.label}</option>)}
        </Select>
      )}
    </div>
  );
}

export function SortHeader({ field, children, className, defaultDir = "desc" }: { field: string; children: ReactNode; className?: string; defaultDir?: "asc" | "desc" }) {
  const { params, setParams } = useList();
  const activeField = params.get("sort");
  const dir = params.get("dir") === "asc" ? "asc" : "desc";
  const active = activeField === field;
  const Icon = active ? (dir === "asc" ? ArrowUp : ArrowDown) : ArrowUpDown;
  return (
    <th
      scope="col"
      role="columnheader"
      aria-sort={active ? (dir === "asc" ? "ascending" : "descending") : "none"}
      className={cn("px-4 py-3 text-left text-xs font-semibold text-muted-foreground", className)}
    >
      <button
        type="button"
        onClick={() => setParams({ sort: field, dir: active ? (dir === "asc" ? "desc" : "asc") : defaultDir }, { keepPage: false })}
        className={cn("group/sort -mx-1.5 inline-flex items-center gap-1 rounded-md px-1.5 py-1 transition-colors duration-150 hover:bg-surface-sunken hover:text-foreground", active && "text-foreground")}
      >
        {children}
        <Icon className={cn("size-3.5 transition-opacity duration-150", active ? "text-primary" : "opacity-40 group-hover/sort:opacity-80")} aria-hidden />
      </button>
    </th>
  );
}

/**
 * Moves through the pages of a list; not shown while one page holds everything. `framed` gives it
 * a card of its own, under lists that aren't inside one.
 */
export function Pagination({
  page,
  pageSize,
  total,
  pageSizes = [25, 50, 100],
  framed,
}: {
  page: number;
  pageSize: number;
  total: number;
  pageSizes?: number[];
  framed?: boolean;
}) {
  const { setParams } = useList();
  const pages = Math.max(1, Math.ceil(total / pageSize));
  const open = (p: number) => setParams({ page: p > 1 ? String(p) : null }, { keepPage: true });
  // The last page can empty while someone works on it, and an old link can point past the end.
  const beyond = total > 0 && page > pages;
  const back = useEffectEvent(() => open(pages));
  useEffect(() => {
    if (beyond) back();
  }, [beyond]);
  if (beyond || total <= pageSizes[0]) return null;

  const go = (p: number) => {
    open(p);
    window.scrollTo({ top: 0 });
  };
  return (
    <div
      className={cn(
        "flex flex-col items-center justify-between gap-3 border-border px-4 py-3 text-sm text-muted-foreground sm:flex-row",
        framed ? "mt-6 rounded-xl border bg-surface shadow-xs" : "border-t",
      )}
    >
      <p className="tabular">
        Showing <span className="text-foreground">{formatNumber((page - 1) * pageSize + 1)}–{formatNumber(Math.min(total, page * pageSize))}</span> of{" "}
        <span className="text-foreground">{formatNumber(total)}</span>
      </p>
      <div className="flex items-center gap-2">
        <label className="hidden items-center gap-2 sm:flex">
          <span className="text-xs">Rows</span>
          <select
            value={pageSize}
            onChange={(e) => setParams({ size: e.target.value === String(pageSizes[0]) ? null : e.target.value })}
            className="h-9 rounded-lg border border-border-strong bg-surface px-2 text-sm transition-colors duration-150 hover:border-subtle-foreground"
            aria-label="Rows per page"
          >
            {pageSizes.map((s) => <option key={s} value={s}>{s}</option>)}
          </select>
        </label>
        <Button variant="secondary" size="icon-sm" onClick={() => go(page - 1)} disabled={page <= 1} aria-label="Previous page">
          <ChevronLeft />
        </Button>
        <span className="tabular min-w-24 text-center text-xs">Page {formatNumber(page)} of {formatNumber(pages)}</span>
        <Button variant="secondary" size="icon-sm" onClick={() => go(page + 1)} disabled={page >= pages} aria-label="Next page">
          <ChevronRight />
        </Button>
      </div>
    </div>
  );
}
