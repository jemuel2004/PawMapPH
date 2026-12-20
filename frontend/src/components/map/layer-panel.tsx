"use client";

import { RotateCcw, ShieldAlert } from "lucide-react";
import { useMemo, useSyncExternalStore, type ReactNode } from "react";
import { AreaSelect, type AreaValue } from "@/components/forms/area-select";
import { SpeciesSearch } from "@/components/forms/combobox";
import { Button } from "@/components/ui/button";
import { Select } from "@/components/ui/form-controls";
import { Switch } from "@/components/ui/switch";
import { IUCN_LABELS } from "@pawmap/shared/constants";
import { formatNumber } from "@pawmap/shared/format";
import { cn } from "@/utils";
import { iconDataUrl, LAYER_COLORS, LEGEND_ICON } from "./icons";
import { LAYER_KEYS, LAYER_LABELS, LAYER_SHORT, RESCUE_GROUPS, type LayerKey, type Show } from "./layers";
import { ISLANDS } from "./view-3d";

export type RecordFilters = { category: string; iucn: string; from: string; to: string; species: { id: number; label: string } | null };
export const NO_FILTERS: RecordFilters = { category: "", iucn: "", from: "", to: "", species: null };
export type LiveState = "connecting" | "live" | "reconnecting";

const toggled = (list: string[], id: string) => (list.includes(id) ? list.filter((x) => x !== id) : [...list, id]);

/** What the map shows: a switch for each layer, then the area and the wildlife record filters. */
export function LayerPanel({
  categories,
  layers,
  onLayers,
  counts,
  show,
  onShow,
  area,
  onArea,
  filters,
  onFilters,
  onReset,
  live,
  precise,
  onFly,
}: {
  categories: { id: number; name: string }[];
  layers: Record<LayerKey, boolean>;
  onLayers: (layers: Record<LayerKey, boolean>) => void;
  counts: Partial<Record<LayerKey, number>>;
  show: Show;
  onShow: (show: Show) => void;
  area: AreaValue;
  onArea: (area: AreaValue) => void;
  filters: RecordFilters;
  onFilters: (filters: RecordFilters) => void;
  /** Clears every filter; left out when none is set. */
  onReset?: () => void;
  live: LiveState;
  /** The viewer sees exact places. */
  precise: boolean;
  /** Takes the map to a part of the country: [west, south, east, north]. */
  onFly: (box: number[]) => void;
}) {
  const years = useMemo(() => {
    const now = new Date().getFullYear();
    return Array.from({ length: now - 1979 }, (_, i) => String(now - i));
  }, []);
  const hints: Partial<Record<LayerKey, string>> = precise
    ? { rescues: "Open cases" }
    : { rescues: "Approximate places", lostfound: "Approximate places" };
  const choices: Partial<Record<LayerKey, ReactNode>> = {
    // The management map has open cases only.
    rescues: RESCUE_GROUPS.filter((g) => !precise || g.id !== "closed").map((g) => (
      <Chip key={g.id} on={show.rescues.includes(g.id)} onClick={() => onShow({ ...show, rescues: toggled(show.rescues, g.id) })}>{g.label}</Chip>
    )),
    lostfound: (
      <>
        <Chip on={show.lostfound.includes("lost")} onClick={() => onShow({ ...show, lostfound: toggled(show.lostfound, "lost") })}>Lost</Chip>
        <Chip on={show.lostfound.includes("found")} onClick={() => onShow({ ...show, lostfound: toggled(show.lostfound, "found") })}>Found</Chip>
      </>
    ),
    shelters: <Chip on={show.verifiedShelters} onClick={() => onShow({ ...show, verifiedShelters: !show.verifiedShelters })}>Verified only</Chip>,
    services: <Chip on={show.verifiedServices} onClick={() => onShow({ ...show, verifiedServices: !show.verifiedServices })}>Verified only</Chip>,
  };

  return (
    <div className="space-y-6">
      <section>
        <Heading>
          Show on the map
          <span className="flex items-center gap-1.5 font-normal" title="The map updates as reports and listings change">
            <span className={cn("size-1.5 rounded-full", live === "live" ? "bg-success" : "animate-shimmer bg-warning")} aria-hidden />
            {live === "live" ? "Live" : live === "connecting" ? "Connecting" : "Reconnecting"}
          </span>
        </Heading>
        <ul className="space-y-1">
          {LAYER_KEYS.map((key) => (
            <li key={key}>
              <label className="flex min-h-11 cursor-pointer items-center gap-3 rounded-md px-2 py-1.5 hover:bg-surface-muted">
                <LayerIcon layer={key} />
                <span className="min-w-0 flex-1">
                  <span className="block text-sm font-medium">{LAYER_SHORT[key]}</span>
                  {hints[key] && <span className="block text-xs text-subtle-foreground">{hints[key]}</span>}
                </span>
                <span className="tabular text-xs text-muted-foreground">{counts[key] === undefined ? "…" : formatNumber(counts[key])}</span>
                <Switch checked={layers[key]} onCheckedChange={(on) => onLayers({ ...layers, [key]: on })} aria-label={`Show ${LAYER_LABELS[key]}`} />
              </label>
              {layers[key] && choices[key] && <div className="mb-1 ml-10 mt-0.5 flex flex-wrap gap-1.5">{choices[key]}</div>}
            </li>
          ))}
        </ul>
      </section>

      <section>
        <Heading>Area</Heading>
        <div className="mb-2 grid grid-cols-3 gap-1.5" role="group" aria-label="Fly to">
          {ISLANDS.map(({ name, box }) => (
            <Button key={name} size="sm" variant="secondary" className="px-1" onClick={() => onFly(box)}>{name}</Button>
          ))}
        </div>
        <AreaSelect value={area} onChange={onArea} depth="province" compact />
      </section>

      <section className={cn(!layers.observations && "opacity-50")} inert={!layers.observations}>
        <Heading>Wildlife records</Heading>
        <div className="space-y-2">
          <SpeciesSearch
            selected={filters.species?.label}
            onSelect={(s) => onFilters({ ...filters, species: { id: s.id, label: s.common_name ?? s.scientific_name } })}
            onClear={() => onFilters({ ...filters, species: null })}
          />
          <Select aria-label="Animal category" value={filters.category} onChange={(e) => onFilters({ ...filters, category: e.target.value })}>
            <option value="">All categories</option>
            {categories.map((c) => <option key={c.id} value={c.id}>{c.name}</option>)}
          </Select>
          <Select aria-label="Conservation status" value={filters.iucn} onChange={(e) => onFilters({ ...filters, iucn: e.target.value })}>
            <option value="">Any conservation status</option>
            <option value="threatened">Threatened (CR, EN, VU)</option>
            {(["CR", "EN", "VU", "NT", "LC", "DD"] as const).map((k) => <option key={k} value={k}>{IUCN_LABELS[k]}</option>)}
          </Select>
          <div className="grid grid-cols-2 gap-2">
            <Select aria-label="From year" value={filters.from} onChange={(e) => onFilters({ ...filters, from: e.target.value })}>
              <option value="">From any year</option>
              {years.map((y) => <option key={y} value={y}>{y}</option>)}
            </Select>
            <Select aria-label="To year" value={filters.to} onChange={(e) => onFilters({ ...filters, to: e.target.value })}>
              <option value="">To present</option>
              {years.map((y) => <option key={y} value={y}>{y}</option>)}
            </Select>
          </div>
        </div>
        {!precise && (
          <p className="mt-3 flex gap-2 text-xs text-muted-foreground">
            <ShieldAlert className="mt-px size-3.5 shrink-0" aria-hidden />
            Hollow dots are endangered species, shown only roughly to protect them from poaching.
          </p>
        )}
      </section>

      {onReset && (
        <Button variant="secondary" size="sm" className="w-full" onClick={onReset}>
          <RotateCcw /> Clear all filters
        </Button>
      )}

      <p className="text-xs text-subtle-foreground">Tip: right-click the map, or press and hold on a phone, to see the address of a spot and get directions to it.</p>
    </div>
  );
}

const Heading = ({ children }: { children: ReactNode }) => (
  <h2 className="mb-2 flex items-center justify-between text-xs font-semibold text-muted-foreground">{children}</h2>
);

/** A filter switch under a layer. */
function Chip({ on, onClick, children }: { on: boolean; onClick: () => void; children: ReactNode }) {
  return (
    <button
      type="button"
      aria-pressed={on}
      onClick={onClick}
      className={cn(
        "rounded-full border px-2.5 py-1 text-xs transition-colors",
        on ? "border-primary/40 bg-primary-soft text-primary-soft-foreground" : "border-border text-muted-foreground hover:bg-surface-muted",
      )}
    >
      {children}
    </button>
  );
}

const noSubscription = () => () => {};

/** What marks a layer on the map: its pin, or for wildlife records a dot. */
export function LayerIcon({ layer, className }: { layer: LayerKey; className?: string }) {
  // Drawn on a canvas, so only in the browser; the server renders a placeholder.
  const src = useSyncExternalStore(noSubscription, () => iconDataUrl(LEGEND_ICON[layer] ?? ""), () => "");
  return (
    <span className={cn("flex h-7 w-5.5 shrink-0 items-center justify-center", className)} aria-hidden>
      {layer === "observations" ? (
        <span className="size-3.5 rounded-full border-2 border-white shadow-[0_0_0_1px_rgba(0,0,0,.08)]" style={{ background: LAYER_COLORS.observations }} />
      ) : (
        // eslint-disable-next-line @next/next/no-img-element
        src && <img src={src} alt="" className="h-7 w-auto max-w-none" />
      )}
    </span>
  );
}
