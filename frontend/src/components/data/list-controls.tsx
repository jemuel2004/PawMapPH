"use client";

import { usePathname, useRouter, useSearchParams } from "next/navigation";
import { ArrowDown, ArrowUp, ArrowUpDown, ChevronLeft, ChevronRight, LoaderCircle, Search, X } from "lucide-react";
import { motion } from "motion/react";
import {
  createContext,
  use,
  useId,
  useRef,
  useState,
  useTransition,
  type ReactNode,
} from "react";
import { Button } from "@/components/ui/button";
import { Select } from "@/components/ui/form-controls";
import { cn } from "@/utils";

type Ctx = {
  pending: boolean;
  params: URLSearchParams;
  setParams: (updates: Record<string, string | null | undefined>, opts?: { keepPage?: boolean }) => void;
};

const ListContext = createContext<Ctx | null>(null);

/** Owns the URL-driven list state and a transition so the list can dim while loading. */
export function ListProvider({ children }: { children: ReactNode }) {
  const router = useRouter();
  const pathname = usePathname();
  const searchParams = useSearchParams();
  const [pending, startTransition] = useTransition();

  const setParams: Ctx["setParams"] = (updates, opts) => {
    const next = new URLSearchParams(searchParams.toString());
    for (const [k, v] of Object.entries(updates)) {
      if (v === null || v === undefined || v === "") next.delete(k);
      else next.set(k, v);
    }
    if (!opts?.keepPage) next.delete("page");
    const qs = next.toString();
    startTransition(() => router.replace(qs ? `${pathname}?${qs}` : pathname, { scroll: false }));
  };

  return (
    <ListContext value={{ pending, params: new URLSearchParams(searchParams.toString()), setParams }}>
      {children}
    </ListContext>
  );
}

export function useList() {
  const ctx = use(ListContext);
  if (!ctx) throw new Error("useList must be used inside <ListProvider>");
  return ctx;
}

/** Keeps the previous results on screen, dimmed, while new ones load. */
export function PendingRegion({ children, className }: { children: ReactNode; className?: string }) {
  const { pending } = useList();
  return (
    <div className={cn("transition-[opacity,filter] duration-200", pending && "pointer-events-none opacity-50 saturate-50", className)} aria-busy={pending}>
      {children}
    </div>
  );
}

export function SearchInput({ name = "q", placeholder = "Search…", className }: { name?: string; placeholder?: string; className?: string }) {
  const { params, setParams, pending } = useList();
  const current = params.get(name) ?? "";
  const [value, setValue] = useState(current);
  const [synced, setSynced] = useState(current);
  const timer = useRef<ReturnType<typeof setTimeout> | null>(null);

  // Follow the URL when it changes elsewhere (e.g. "Clear filters").
  if (synced !== current) {
    setSynced(current);
    setValue(current);
  }

  const update = (v: string) => {
    setValue(v);
    if (timer.current) clearTimeout(timer.current);
    timer.current = setTimeout(() => setParams({ [name]: v.trim() || null }), 350);
  };

  return (
    <div className={cn("relative w-full sm:w-72", className)}>
      <input
        type="search"
        value={value}
        onChange={(e) => update(e.target.value)}
        onKeyDown={(e) => {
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
  return (
    <Select
      aria-label={label}
      value={params.get(name) ?? ""}
      onChange={(e) => setParams({ [name]: e.target.value || null })}
      className={cn("w-full sm:w-auto sm:min-w-40", className)}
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

/** Segmented status tabs bound to a URL param, with optional counts. */
export function FilterTabs({
  name,
  options,
  className,
}: {
  name: string;
  options: { value: string; label: string; count?: number }[];
  className?: string;
}) {
  const { params, setParams } = useList();
  const active = params.get(name) ?? "";
  const pill = useId();
  return (
    <div className={cn("max-w-full overflow-x-auto", className)}>
      <motion.div role="tablist" layoutScroll className="inline-flex gap-1 rounded-xl border border-border bg-surface-muted p-1">
        {options.map((o) => {
          const selected = active === o.value;
          return (
            <button
              key={o.value}
              role="tab"
              aria-selected={selected}
              onClick={() => setParams({ [name]: o.value || null })}
              className={cn(
                "relative flex h-9 shrink-0 items-center gap-2 rounded-lg px-3.5 text-sm font-medium transition-colors duration-150",
                selected ? "text-foreground" : "text-muted-foreground hover:text-foreground",
              )}
            >
              {selected && (
                <motion.span
                  layoutId={pill}
                  className="absolute inset-0 rounded-lg bg-surface shadow-sm ring-1 ring-border"
                  transition={{ type: "spring", stiffness: 480, damping: 38 }}
                />
              )}
              <span className="relative">{o.label}</span>
              {o.count !== undefined && (
                <span
                  className={cn(
                    "tabular relative rounded-full px-1.5 text-2xs font-semibold leading-5 transition-colors duration-150",
                    selected ? "bg-primary-soft text-primary-soft-foreground" : "bg-surface-sunken text-muted-foreground",
                  )}
                >
                  {o.count.toLocaleString()}
                </span>
              )}
            </button>
          );
        })}
      </motion.div>
    </div>
  );
}

export function FilterBar({ children, filterKeys = [], className }: { children: ReactNode; filterKeys?: string[]; className?: string }) {
  const { params, setParams } = useList();
  const active = filterKeys.filter((k) => params.get(k));
  return (
    <div className={cn("mb-5 flex flex-col gap-2.5 sm:flex-row sm:flex-wrap sm:items-center", className)}>
      {children}
      {active.length > 0 && (
        <Button
          variant="ghost"
          size="sm"
          className="animate-fade-in self-start text-muted-foreground sm:self-auto"
          onClick={() => setParams(Object.fromEntries(active.map((k) => [k, null])))}
        >
          <X /> Clear filters
        </Button>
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
      aria-sort={active ? (dir === "asc" ? "ascending" : "descending") : "none"}
      className={cn("px-4 py-3 text-left text-xs font-semibold text-muted-foreground", className)}
    >
      <button
        type="button"
        onClick={() => setParams({ sort: field, dir: active ? (dir === "asc" ? "desc" : "asc") : defaultDir }, { keepPage: false })}
        className={cn("group/sort -mx-1.5 inline-flex items-center gap-1 rounded-md px-1.5 py-1 transition-colors duration-150 hover:bg-surface-sunken hover:text-foreground", active && "text-foreground")}
      >
        {children}
        <Icon key={active ? dir : "none"} className={cn("size-3.5 transition-opacity duration-150", active ? "animate-fade-up text-primary" : "opacity-40 group-hover/sort:opacity-80")} aria-hidden />
      </button>
    </th>
  );
}

export function Pagination({ page, pageSize, total, pageSizes = [25, 50, 100] }: { page: number; pageSize: number; total: number; pageSizes?: number[] }) {
  const { setParams } = useList();
  const pages = Math.max(1, Math.ceil(total / pageSize));
  const from = total === 0 ? 0 : (page - 1) * pageSize + 1;
  const to = Math.min(total, page * pageSize);
  const go = (p: number) => {
    setParams({ page: p > 1 ? String(p) : null }, { keepPage: true });
    window.scrollTo({ top: 0, behavior: "smooth" });
  };
  return (
    <div className="flex flex-col items-center justify-between gap-3 border-t border-border px-4 py-3 text-sm text-muted-foreground sm:flex-row">
      <p className="tabular">
        {total === 0 ? "No results" : <>Showing <span className="text-foreground">{from.toLocaleString()}–{to.toLocaleString()}</span> of <span className="text-foreground">{total.toLocaleString()}</span></>}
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
        <span className="tabular min-w-24 text-center text-xs">Page {page.toLocaleString()} of {pages.toLocaleString()}</span>
        <Button variant="secondary" size="icon-sm" onClick={() => go(page + 1)} disabled={page >= pages} aria-label="Next page">
          <ChevronRight />
        </Button>
      </div>
    </div>
  );
}
