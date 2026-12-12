"use client";

import type { GeoJSONSource, Map as MapLibre, MapMouseEvent, MapTouchEvent } from "maplibre-gl";
import { Dialog as D } from "radix-ui";
import { Layers, LoaderCircle, MapPinned, X } from "lucide-react";
import { useCallback, useEffect, useRef, useState, type ComponentProps, type KeyboardEvent, type ReactNode } from "react";
import type { AreaValue } from "@/components/forms/area-select";
import { PlaceSearch, type PlaceHit } from "@/components/forms/combobox";
import { useLiveStream } from "@/hooks/use-live-stream";
import { useMediaQuery } from "@/hooks/use-media-query";
import { locationProblem, useMyLocation } from "@/hooks/use-my-location";
import { cn } from "@/utils";
import { keepDrawn } from "./basemaps";
import { Directions, type RouteTarget } from "./directions";
import {
  addExploreLayers,
  isShown,
  LAYER_KEYS,
  LAYER_LABELS,
  markersAt,
  PLACE_LAYERS,
  placeId,
  revealLayer,
  SHOW_ALL,
  showLayers,
  showMe,
  showPlaces,
  showRecords,
  showSelected,
  type LayerKey,
  type PlaceLayer,
  type Show,
} from "./explore-layers";
import { FeatureDetails, type RecordActions, type Selection } from "./feature-details";
import { LayerPanel, NO_FILTERS, type LiveState, type RecordFilters } from "./layer-panel";
import { MapCanvas } from "./map-canvas";
import { coveredEdges } from "./map-panel";
import { NearPanel } from "./near-panel";

const NO_AREA: AreaValue = { region: "", province: "", city: "", barangay: "" };
const ALL_LAYERS = Object.fromEntries(LAYER_KEYS.map((k) => [k, true])) as Record<LayerKey, boolean>;
type LoadState = "loading" | "ready" | "failed";
type Point = [lng: number, lat: number];
const rounded = (lng: number, lat: number): Point => [Number(lng.toFixed(6)), Number(lat.toFixed(6))];

/** The address parameters that choose which wildlife records are shown and counted. */
function recordQuery(f: RecordFilters, area: AreaValue, precise: boolean, version: number) {
  const params = new URLSearchParams();
  const values = { ...f, species: f.species?.id, region: area.region, province: area.province, precise: precise ? 1 : 0, fresh: version };
  for (const [key, value] of Object.entries(values)) if (value) params.set(key, String(value));
  return params.toString();
}
const recordTiles = (query: string) => `${window.location.origin}/api/tiles/observations/{z}/{x}/{y}${query ? `?${query}` : ""}`;

/**
 * The main map: wildlife records, rescue cases, lost and found pets, shelters and clinics, with
 * search, filters, a card for the chosen place, places nearby and directions.
 */
export function ExploreMap({
  categories,
  initialLayers,
  initialSpecies,
  initialView,
  precise = false,
  may,
  className,
  renderObservationActions,
}: {
  categories: { id: number; name: string }[];
  initialLayers?: Partial<Record<LayerKey, boolean>>;
  initialSpecies?: { id: number; label: string } | null;
  /** Where the map opens (e.g. the spot clicked on a preview map); the whole country otherwise. */
  initialView?: { center: [number, number]; zoom: number };
  precise?: boolean;
  /** What the viewer may send in from a card. */
  may: { report: boolean; correct: boolean };
  className?: string;
  renderObservationActions?: RecordActions;
}) {
  const rootRef = useRef<HTMLDivElement>(null);
  // On phones the map already covers the screen, so there is no full-screen button.
  const wide = useMediaQuery("(min-width: 40rem)");
  const [map, setMap] = useState<MapLibre | null>(null);
  const [layers, setLayers] = useState<Record<LayerKey, boolean>>({ ...ALL_LAYERS, ...initialLayers });
  const [filters, setFilters] = useState<RecordFilters>({ ...NO_FILTERS, species: initialSpecies ?? null });
  const [area, setArea] = useState(NO_AREA);
  const [show, setShow] = useState<Show>(SHOW_ALL);
  const [counts, setCounts] = useState<Partial<Record<LayerKey, number>>>({});
  const [loads, setLoads] = useState<Partial<Record<LayerKey, LoadState>>>({});
  const [live, setLive] = useState<LiveState>("connecting");
  const [justUpdated, setJustUpdated] = useState(false);
  // Bumped to load the record tiles again without the cache, after someone changes a record.
  const [version, setVersion] = useState(0);
  const query = recordQuery(filters, area, precise, version);

  // One card at a time: directions lie over the chosen place, which lies over the places nearby.
  const [selected, setSelected] = useState<Selection | null>(null);
  const [routeTo, setRouteTo] = useState<RouteTarget | null>(null);
  const [near, setNear] = useState<{ from: Point | null; ofMap: boolean } | null>(null);
  const cardOpen = Boolean(routeTo || selected || near);
  const [filtersOpen, setFiltersOpen] = useState(false);
  const [sidebar, setSidebar] = useState(true);

  // `dot`: the map has to draw it, as the locate button shows a dot of its own.
  const [me, setMe] = useState<{ at: Point; dot: boolean } | null>(null);
  const { locating, locate, cancel: stopLocating } = useMyLocation();
  const [noLocation, setNoLocation] = useState<string | null>(null);

  // Map handlers are registered once; they read current values from here.
  const latest = useRef({ query, show, province: "", routing: false, near, placeOpen: false });
  useEffect(() => {
    latest.current = { query, show, province: area.province, routing: Boolean(routeTo), near, placeOpen: Boolean(routeTo || selected) };
  });
  /** The zoom to move to when the next card opens. Without one, the map moves only if the card would cover the place. */
  const zoomTo = useRef<number | null>(null);
  const select = useCallback((s: Selection | null, zoom: number | null = null) => {
    zoomTo.current = zoom;
    setRouteTo(null);
    setSelected(s);
  }, []);

  // --- Places -----------------------------------------------------------------------

  /** Everything each layer loaded, before the filters, and the number of its newest request. */
  const places = useRef<Partial<Record<PlaceLayer, GeoJSON.Feature[]>>>({});
  const turns = useRef<Partial<Record<PlaceLayer, number>>>({});

  const drawPlaces = useCallback((layer: PlaceLayer) => {
    if (!map || !places.current[layer]) return;
    const features = places.current[layer].filter((f) => isShown(layer, f.properties ?? {}, latest.current.show));
    showPlaces(map, layer, features);
    revealLayer(map, layer);
    setCounts((c) => ({ ...c, [layer]: features.length }));
  }, [map]);

  /** `quietly`: the layer is already on the map and only catches up with a change. */
  const loadPlaces = useCallback(async (layer: PlaceLayer, quietly = false) => {
    const turn = (turns.current[layer] = (turns.current[layer] ?? 0) + 1);
    const isLatest = () => turns.current[layer] === turn;
    const params = new URLSearchParams();
    if (latest.current.province) params.set("province", latest.current.province);
    if (precise && layer === "rescues") params.set("scope", "open");
    if (!quietly) setLoads((l) => ({ ...l, [layer]: "loading" }));
    try {
      const res = await fetch(`/api/map/${layer}?${params}`, { signal: AbortSignal.timeout(20_000), cache: quietly ? "no-store" : "default" });
      if (!res.ok) throw new Error(`HTTP ${res.status}`);
      const { features } = (await res.json()) as GeoJSON.FeatureCollection;
      if (!isLatest()) return;
      places.current[layer] = features;
      drawPlaces(layer);
      setLoads((l) => ({ ...l, [layer]: "ready" }));
      if (quietly) setJustUpdated(true);
      // An open card follows changes to its place, such as a new status.
      setSelected((s) => {
        if (s?.kind !== layer) return s;
        const now = features.find((f) => placeId(layer, f.properties ?? {}) === placeId(layer, s.props));
        return now ? { ...s, props: now.properties ?? {} } : s;
      });
    } catch {
      if (isLatest() && !quietly) setLoads((l) => ({ ...l, [layer]: "failed" }));
    }
  }, [precise, drawPlaces]);

  useEffect(() => {
    if (!map) return;
    // eslint-disable-next-line react-hooks/set-state-in-effect -- marks the layers as loading while they are fetched
    for (const layer of PLACE_LAYERS) void loadPlaces(layer);
    const requests = turns.current;
    // Answers that arrive after the area changed or the map closed are ignored.
    return () => {
      for (const layer of PLACE_LAYERS) requests[layer] = (requests[layer] ?? 0) + 1;
    };
  }, [map, area.province, loadPlaces]);

  // The status filters apply to what is already loaded.
  useEffect(() => {
    if (map) return keepDrawn(map, () => PLACE_LAYERS.forEach(drawPlaces));
  }, [map, show, drawPlaces]);

  // The server names each layer that changed; a burst of changes reloads it once.
  const reloads = useRef<Partial<Record<PlaceLayer, number>>>({});
  const reloadSoon = (layer: PlaceLayer) => {
    window.clearTimeout(reloads.current[layer]);
    reloads.current[layer] = window.setTimeout(() => void loadPlaces(layer, true), 600);
  };
  useLiveStream(
    "/api/map/stream",
    {
      ready: () => setLive("live"),
      change: (data) => {
        const { layer } = JSON.parse(data) as { layer: PlaceLayer };
        if (PLACE_LAYERS.includes(layer)) reloadSoon(layer);
      },
    },
    { onReturn: () => PLACE_LAYERS.forEach(reloadSoon), onDrop: () => setLive("reconnecting") },
  );
  useEffect(() => {
    const timers = reloads.current;
    return () => Object.values(timers).forEach((t) => window.clearTimeout(t));
  }, []);
  useEffect(() => {
    if (!justUpdated) return;
    const t = window.setTimeout(() => setJustUpdated(false), 3500);
    return () => window.clearTimeout(t);
  }, [justUpdated]);

  // --- Wildlife records ---------------------------------------------------------------

  useEffect(() => {
    if (map) return keepDrawn(map, () => showRecords(map, recordTiles(query)));
  }, [map, query]);

  const [countAttempt, setCountAttempt] = useState(0);
  useEffect(() => {
    if (!map) return;
    let alive = true;
    const finish = (state: LoadState) => setLoads((l) => ({ ...l, observations: state }));
    finish("loading");
    fetch(`/api/map/observations/count?${query}`, { signal: AbortSignal.timeout(20_000) })
      .then((r) => (r.ok ? r.json() : Promise.reject()))
      .then(({ count }: { count: number }) => {
        if (!alive) return;
        setCounts((c) => ({ ...c, observations: count }));
        finish("ready");
      })
      .catch(() => alive && finish("failed"));
    return () => {
      alive = false;
    };
  }, [map, query, countAttempt]);

  // --- The map --------------------------------------------------------------------------

  const onReady = useCallback((map: MapLibre) => {
    addExploreLayers(map, recordTiles(latest.current.query));
    // Wildlife clusters fade in once their first tiles have loaded.
    const onTiles = (e: { sourceId?: string; isSourceLoaded?: boolean }) => {
      if (e.sourceId !== "pm-observations" || !e.isSourceLoaded) return;
      map.off("sourcedata", onTiles);
      revealLayer(map, "observations");
    };
    map.on("sourcedata", onTiles);

    const reach = window.matchMedia("(pointer: coarse)").matches ? 18 : 6;
    const open = async (point: { x: number; y: number }) => {
      const [marker, ...others] = markersAt(map, point, reach);
      const zoom = map.getZoom();
      if (!marker) {
        // A click on the bare map closes the card. Directions stay until they are closed.
        if (!latest.current.routing) select(null);
      } else if (others.length) {
        select({ kind: "several", coords: marker.coords, places: [marker, ...others].map((m) => ({ kind: m.layer as PlaceLayer, props: m.props, coords: m.coords })) });
      } else if (marker.layer === "observations") {
        // Records that can't be told apart by zooming in (many at one birding spot, say) are listed.
        if (!marker.cluster) select({ kind: "observation", id: String(marker.props.id), coords: marker.coords });
        else if (zoom < 14.5) map.easeTo({ center: marker.coords, zoom: Math.min(zoom + 2.5, 16) });
        else select({ kind: "cell", coords: marker.coords, z: Math.min(16, Math.floor(zoom)), count: Number(marker.props.count), query: latest.current.query });
      } else if (marker.cluster) {
        const source = map.getSource(`pm-${marker.layer}`) as GeoJSONSource;
        map.easeTo({ center: marker.coords, zoom: (await source.getClusterExpansionZoom(Number(marker.props.cluster_id))) + 0.5 });
      } else {
        select({ kind: marker.layer, props: marker.props, coords: marker.coords });
      }
    };

    // Right-click, or press and hold on a touch screen, drops a pin with its address.
    let heldAt = 0;
    const dropPin = ({ lngLat }: MapMouseEvent | MapTouchEvent) => {
      if (Date.now() - heldAt < 1000) return; // Some phones report one long press in both ways.
      heldAt = Date.now();
      select({ kind: "here", coords: rounded(lngLat.lng, lngLat.lat) });
    };
    map.on("contextmenu", (e) => {
      e.preventDefault();
      dropPin(e);
    });
    let hold: number | undefined;
    let start = { x: 0, y: 0 };
    const cancelHold = () => window.clearTimeout(hold);
    map.on("touchstart", (e) => {
      cancelHold();
      if (e.originalEvent.touches.length !== 1) return;
      start = e.point;
      hold = window.setTimeout(() => dropPin(e), 550);
    });
    map.on("touchmove", (e) => {
      if (Math.hypot(e.point.x - start.x, e.point.y - start.y) > 10) cancelHold();
    });
    map.on("touchend", cancelHold);
    map.on("touchcancel", cancelHold);
    map.on("click", (e) => {
      // Lifting the finger that dropped a pin isn't a tap.
      if (Date.now() - heldAt > 800) void open(e.point);
    });

    setMap(map);
    return () => {
      cancelHold();
      setMap(null);
    };
  }, [select]);

  useEffect(() => {
    if (map) return keepDrawn(map, () => showLayers(map, layers));
  }, [map, layers]);

  useEffect(() => {
    if (map) return keepDrawn(map, () => showMe(map, me?.dot ? me.at : null));
  }, [map, me]);

  // The chosen place is ringed, and kept clear of its card (which covers half the map on a phone).
  const spot = selected?.coords;
  const bare = selected?.kind === "here";
  useEffect(() => {
    if (map) return keepDrawn(map, () => showSelected(map, spot ?? null, bare));
  }, [map, spot, bare]);
  useEffect(() => {
    const card = rootRef.current?.querySelector("[data-map-panel]");
    if (!map || !spot || !card) return;
    const keepClear = () => {
      if (map.isMoving()) return void map.once("moveend", keepClear);
      const { top, right, bottom, left } = coveredEdges(map);
      const { clientWidth: width, clientHeight: height } = map.getContainer();
      const { x, y } = map.project(spot);
      const zoom = zoomTo.current;
      zoomTo.current = null;
      if (zoom === null && x > left && x < width - right && y > top && y < height - bottom) return;
      map.flyTo({
        center: spot,
        offset: [(left - right) / 2, (top - bottom) / 2],
        zoom: Math.max(zoom ?? 0, map.getZoom()),
        duration: zoom === null ? 450 : 900,
      });
    };
    // Checked again as the card grows with its details, until the viewer moves the map themselves.
    const watch = new ResizeObserver(keepClear);
    const stop = () => {
      watch.disconnect();
      map.off("moveend", keepClear);
    };
    watch.observe(card);
    map.on("dragstart", stop);
    map.on("wheel", stop);
    return () => {
      stop();
      map.off("dragstart", stop);
      map.off("wheel", stop);
    };
  }, [map, spot]);

  const fitArea = useCallback((level: "region" | "province" | "city" | "barangay", code: string, otherwise?: () => void) => {
    if (!map) return;
    fetch(`/api/geo?op=bounds&level=${level}&code=${code}`)
      .then((r) => (r.ok ? r.json() : Promise.reject()))
      .then(({ bbox: [west, south, east, north] }: { bbox: number[] }) =>
        map.fitBounds([[west, south], [east, north]], { padding: coveredEdges(map), maxZoom: 16, duration: 900 }),
      )
      .catch(() => otherwise?.());
  }, [map]);
  useEffect(() => {
    if (area.province) fitArea("province", area.province);
    else if (area.region) fitArea("region", area.region);
  }, [area.region, area.province, fitArea]);

  const goToPlace = (p: PlaceHit) => {
    if (p.kind === "place") return select({ kind: "here", coords: [p.lng, p.lat], name: p.name, area: p.parent }, 17);
    select(null);
    fitArea(p.kind, p.code, () => map?.flyTo({ center: [p.lng, p.lat], zoom: p.kind === "barangay" ? 15 : 12 }));
  };

  // --- The viewer's position ------------------------------------------------------------

  const requestPosition = useCallback((then?: (at: Point) => void) => {
    setNoLocation(null);
    locate(
      ({ lng, lat }) => {
        const at = rounded(lng, lat);
        setNoLocation(null);
        setMe({ at, dot: true });
        then?.(at);
      },
      // Said on the card that asked for it.
      (problem) => setNoLocation(locationProblem(problem).join(". ")),
    );
  }, [locate]);

  const openNear = () => {
    const goTo = (at: Point) => map?.flyTo({ center: at, zoom: Math.max(map.getZoom(), 13), duration: 800 });
    select(null);
    setNear({ from: me?.at ?? null, ofMap: false });
    if (me) return goTo(me.at);
    requestPosition((at) => {
      // While the browser was asking, the card may have been closed or another one opened over it.
      const { near, placeOpen } = latest.current;
      if (!near || near.from) return;
      setNear({ from: at, ofMap: false });
      if (!placeOpen) goTo(at);
    });
  };

  // --- Screen -----------------------------------------------------------------------------

  const filtersSet = Object.values(filters).some(Boolean) || Boolean(area.region) || show !== SHOW_ALL;
  const resetFilters = () => {
    setFilters(NO_FILTERS);
    setArea(NO_AREA);
    setShow(SHOW_ALL);
  };
  const retry = () => {
    for (const layer of PLACE_LAYERS) if (loads[layer] === "failed") void loadPlaces(layer);
    if (loads.observations === "failed") setCountAttempt((n) => n + 1);
  };
  const onKeyDown = (e: KeyboardEvent) => {
    if (e.key !== "Escape" || e.defaultPrevented) return;
    if (routeTo) setRouteTo(null);
    else if (selected) select(null);
    else setNear(null);
  };

  const panel = (
    <LayerPanel
      categories={categories}
      layers={layers}
      onLayers={setLayers}
      counts={counts}
      show={show}
      onShow={setShow}
      area={area}
      onArea={setArea}
      filters={filters}
      onFilters={setFilters}
      onReset={filtersSet ? resetFilters : undefined}
      live={live}
      precise={precise}
    />
  );
  const layersLabel = (
    <>
      <Layers className="size-4.5" aria-hidden />
      <span className="max-sm:sr-only">Layers</span>
      {filtersSet && <span className="size-2 rounded-full bg-accent" role="img" aria-label="(filters are on)" />}
    </>
  );

  return (
    <div ref={rootRef} data-explore-map onKeyDown={onKeyDown} className={cn("relative flex h-full overflow-hidden bg-background", className)}>
      {sidebar && (
        <aside className="hidden w-[340px] shrink-0 overflow-y-auto border-r border-border bg-surface p-4 lg:block" aria-label="Map layers and filters">
          {panel}
        </aside>
      )}
      <div className="relative min-w-0 flex-1">
        <MapCanvas
          className="absolute inset-0"
          onReady={onReady}
          center={initialView?.center}
          zoom={initialView?.zoom}
          basemaps
          rotate
          fullscreen={wide ? rootRef : undefined}
          onLocate={(p) => setMe({ at: rounded(p.lng, p.lat), dot: false })}
          ariaLabel="Map of animals and services in the Philippines"
        />

        {/* On phones the search box and layers fill the first row, so there is room to type. */}
        <div className="pointer-events-none absolute inset-x-3 top-3 z-20 flex flex-col gap-2 sm:flex-row sm:items-start sm:pr-12">
          <div className="flex gap-2 sm:contents">
            <ToolButton className="order-2 lg:hidden sm:order-none" aria-haspopup="dialog" onClick={() => setFiltersOpen(true)}>{layersLabel}</ToolButton>
            <ToolButton className="hidden lg:inline-flex" aria-expanded={sidebar} onClick={() => setSidebar((v) => !v)}>{layersLabel}</ToolButton>
            <PlaceSearch className="pointer-events-auto min-w-0 flex-1 sm:max-w-xs" inputClassName="h-11 border-border shadow-md sm:h-10" placeholder="Search a place or barangay" keepPicked onSelect={goToPlace} />
          </div>
          <div className={cn("flex items-start gap-2", cardOpen && "max-sm:hidden")}>
            <ToolButton aria-expanded={Boolean(near)} onClick={() => (near && !selected && !routeTo ? setNear(null) : openNear())}>
              {locating ? <LoaderCircle className="size-4.5 animate-spin" aria-hidden /> : <MapPinned className="size-4.5" aria-hidden />} Near me
            </ToolButton>
            <MapNotice
              layers={layers}
              loads={loads}
              counts={counts}
              updated={justUpdated}
              onShowAll={() => setLayers(ALL_LAYERS)}
              onRetry={retry}
              onReset={filtersSet ? resetFilters : undefined}
            />
          </div>
        </div>

        {routeTo ? (
          <Directions map={map} target={routeTo} origin={me?.at ?? null} locationProblem={noLocation} onRequestOrigin={() => requestPosition()} onClose={() => setRouteTo(null)} />
        ) : selected ? (
          <FeatureDetails
            selection={selected}
            onClose={() => select(null)}
            onSelect={select}
            onDirections={setRouteTo}
            observationActions={
              renderObservationActions &&
              ((record, refresh) =>
                renderObservationActions(record, () => {
                  refresh();
                  setVersion((v) => v + 1);
                }))
            }
            precise={precise}
            may={may}
          />
        ) : near ? (
          <NearPanel
            from={near.from}
            ofMap={near.ofMap}
            problem={noLocation}
            onLocate={openNear}
            onUseMap={() => {
              stopLocating();
              const { lng, lat } = map!.getCenter();
              setNear({ from: rounded(lng, lat), ofMap: true });
            }}
            onPick={(kind, n) => select({ kind, props: n.props, coords: [n.lng, n.lat] }, 15)}
            onClose={() => setNear(null)}
          />
        ) : null}
      </div>

      <D.Root open={filtersOpen} onOpenChange={setFiltersOpen}>
        <D.Portal>
          <D.Overlay className="fixed inset-0 z-50 bg-black/30 data-[state=closed]:animate-fade-out data-[state=open]:animate-fade-in lg:hidden" />
          <D.Content className="fixed inset-x-0 bottom-0 z-50 flex max-h-[80dvh] flex-col rounded-t-2xl border-t border-border bg-surface shadow-lg data-[state=closed]:animate-sheet-down data-[state=open]:animate-sheet-up lg:hidden">
            <div className="flex shrink-0 items-center justify-between border-b border-border py-1 pl-4 pr-1.5">
              <D.Title className="text-base font-semibold">Layers and filters</D.Title>
              <D.Description className="sr-only">Choose what the map shows and filter wildlife records</D.Description>
              <D.Close className="inline-flex size-11 items-center justify-center rounded-lg text-muted-foreground hover:bg-surface-muted" aria-label="Close">
                <X className="size-5" />
              </D.Close>
            </div>
            <div className="min-h-0 overflow-y-auto overscroll-contain p-4 pb-[calc(1rem+env(safe-area-inset-bottom))]">{panel}</div>
          </D.Content>
        </D.Portal>
      </D.Root>
    </div>
  );
}

function ToolButton({ className, ...props }: ComponentProps<"button">) {
  return (
    <button
      type="button"
      className={cn(
        "pointer-events-auto inline-flex h-11 shrink-0 items-center gap-2 rounded-lg border border-border bg-surface px-3 text-sm shadow-md hover:bg-surface-muted aria-expanded:border-border-strong sm:h-10",
        className,
      )}
      {...props}
    />
  );
}

/** A line beside the toolbar when there is something to say: what failed, why the map is empty, or that it is loading. */
function MapNotice({
  layers,
  loads,
  counts,
  updated,
  onShowAll,
  onRetry,
  onReset,
}: {
  layers: Record<LayerKey, boolean>;
  loads: Partial<Record<LayerKey, LoadState>>;
  counts: Partial<Record<LayerKey, number>>;
  updated: boolean;
  onShowAll: () => void;
  onRetry: () => void;
  onReset?: () => void;
}) {
  const shown = LAYER_KEYS.filter((k) => layers[k]);
  const failed = shown.filter((k) => loads[k] === "failed");
  let notice: ReactNode = null;
  let slow = false;
  if (!shown.length) {
    notice = <>All layers are off. <NoticeButton onClick={onShowAll}>Show all</NoticeButton></>;
  } else if (failed.length) {
    notice = <>{failed.length === 1 ? LAYER_LABELS[failed[0]] : "Some layers"} couldn&apos;t be loaded. <NoticeButton onClick={onRetry}>Try again</NoticeButton></>;
  } else if (shown.some((k) => loads[k] === "loading")) {
    slow = true;
    notice = <><LoaderCircle className="size-3.5 animate-spin" aria-hidden /> Loading…</>;
  } else if (shown.every((k) => counts[k] === 0)) {
    notice = onReset ? <>Nothing matches your filters. <NoticeButton onClick={onReset}>Clear them</NoticeButton></> : "There is nothing to show here yet.";
  } else if (updated) {
    notice = <><span className="size-1.5 rounded-full bg-success" aria-hidden /> Map updated</>;
  }

  return (
    <div role="status">
      {notice && (
        <p
          // Most loads finish before "Loading…" fades in.
          className={cn(
            "pointer-events-auto flex min-h-11 items-center gap-1.5 rounded-lg border border-border bg-surface px-3 py-1.5 text-xs shadow-md animate-fade-in sm:min-h-10",
            slow && "[animation-delay:700ms] [animation-fill-mode:backwards]",
          )}
        >
          {notice}
        </p>
      )}
    </div>
  );
}

const NoticeButton = (props: ComponentProps<"button">) => <button type="button" className="font-medium text-primary hover:underline" {...props} />;
