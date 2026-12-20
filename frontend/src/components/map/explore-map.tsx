"use client";

import type { GeoJSONSource, Map as MapLibre, MapMouseEvent, MapTouchEvent } from "maplibre-gl";
import { Dialog as D } from "radix-ui";
import { LoaderCircle, MapPinned, SlidersHorizontal, X } from "lucide-react";
import { useCallback, useEffect, useRef, useState, type ComponentProps, type KeyboardEvent, type ReactNode } from "react";
import type { AreaValue } from "@/components/forms/area-select";
import { PlaceSearch, type PlaceHit } from "@/components/forms/combobox";
import { useIsDark } from "@/components/layout/theme";
import { useLiveStream } from "@/hooks/use-live-stream";
import { useMediaQuery } from "@/hooks/use-media-query";
import { locationProblem, useMyLocation } from "@/hooks/use-my-location";
import { cn } from "@/utils";
import { chooseAnimal, keepAnimals } from "./animals";
import { keepDrawn } from "./basemaps";
import { Directions, type RouteTarget } from "./directions";
import { addExploreLayers, inkNames, markersAt, PLACE_ICONS, setRecordTiles, showMe, showPlaces, showRecords, showSelected } from "./explore-layers";
import { FeatureDetails, type RecordActions, type Selection } from "./feature-details";
import { HoverLabel } from "./hover-label";
import { LayerIcon, LayerPanel, NO_FILTERS, type LiveState, type RecordFilters } from "./layer-panel";
import { isShown, LAYER_KEYS, LAYER_LABELS, LAYER_SHORT, PLACE_LAYERS, placeId, SHOW_ALL, type LayerKey, type PlaceLayer, type Show } from "./layers";
import { MapCanvas } from "./map-canvas";
import { coveredEdges } from "./map-panel";
import { NearPanel } from "./near-panel";
import { corners, tiltAt, viewOf } from "./view-3d";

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

/** Moves closer to a place. A map seen at an angle leans further over it on the way, as befits the distance. */
const moveCloser = (map: MapLibre, center: Point, zoom: number) =>
  map.flyTo({ center, zoom, pitch: map.getPitch() > 20 ? Math.max(map.getPitch(), tiltAt(zoom)) : map.getPitch(), duration: 1100 });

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
  const dark = useIsDark();
  const [map, setMap] = useState<MapLibre | null>(null);
  /** The map has come to rest where it opens. What is on it appears then, not during the flight. */
  const [landed, setLanded] = useState(false);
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
  const latest = useRef({ query, show, layers, province: "", routing: false, near, placeOpen: false });
  useEffect(() => {
    latest.current = { query, show, layers, province: area.province, routing: Boolean(routeTo), near, placeOpen: Boolean(routeTo || selected) };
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

  const drawPlaces = useCallback(() => {
    if (!map) return;
    const { show, layers } = latest.current;
    const shown = PLACE_LAYERS.flatMap((layer) => {
      const features = places.current[layer]?.filter((f) => isShown(layer, f.properties ?? {}, show));
      if (features) setCounts((c) => (c[layer] === features.length ? c : { ...c, [layer]: features.length }));
      return (layers[layer] && features) || [];
    });
    if (landed) showPlaces(map, shown);
  }, [map, landed]);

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
      places.current[layer] = features.map((f) => ({ ...f, properties: { ...f.properties, layer } }));
      drawPlaces();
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
  const loadNow = useRef(loadPlaces);
  useEffect(() => {
    loadNow.current = loadPlaces;
  });

  useEffect(() => {
    if (!map) return;
    for (const layer of PLACE_LAYERS) void loadNow.current(layer);
    const requests = turns.current;
    // Answers that arrive after the area changed or the map closed are ignored.
    return () => {
      for (const layer of PLACE_LAYERS) requests[layer] = (requests[layer] ?? 0) + 1;
    };
  }, [map, area.province]);

  // The layers and status filters apply to what is already loaded.
  useEffect(() => {
    if (map) return keepDrawn(map, drawPlaces);
  }, [map, show, layers, drawPlaces]);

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

  useEffect(() => {
    if (map && landed) return keepAnimals(map);
  }, [map, landed]);
  useEffect(() => {
    if (map) return keepDrawn(map, () => inkNames(map, dark));
  }, [map, dark]);

  // --- Wildlife records ---------------------------------------------------------------

  useEffect(() => {
    if (map) return keepDrawn(map, () => setRecordTiles(map, recordTiles(query)));
  }, [map, query]);
  useEffect(() => {
    if (map) return keepDrawn(map, () => showRecords(map, layers.observations && landed));
  }, [map, layers.observations, landed]);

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

  const onReady = useCallback((map: MapLibre, arrival: Promise<void>) => {
    addExploreLayers(map, recordTiles(latest.current.query));
    let open = true;
    void arrival.then(() => open && setLanded(true));

    const reach = window.matchMedia("(pointer: coarse)").matches ? 18 : 6;
    const choose = async (point: { x: number; y: number }) => {
      const [marker, ...others] = markersAt(map, point, reach);
      const zoom = map.getZoom();
      if (!marker) {
        // A click on the bare map closes the card. Directions stay until they are closed.
        if (!latest.current.routing) select(null);
      } else if (marker.kind === "place") {
        const spots = [marker, ...others].flatMap((m) => (m.kind === "place" ? [{ kind: m.layer, props: m.props, coords: m.coords }] : []));
        select(spots.length > 1 ? { kind: "several", coords: marker.coords, places: spots } : spots[0]);
      } else if (marker.kind === "places") {
        const source = map.getSource("pm-places") as GeoJSONSource;
        moveCloser(map, marker.coords, (await source.getClusterExpansionZoom(marker.id)) + 0.5);
      } else if (marker.kind === "record") {
        select({ kind: "observation", id: marker.id, coords: marker.coords });
      } else if (zoom < 14.5) {
        moveCloser(map, marker.coords, Math.min(zoom + 2.5, 16));
      } else {
        // Records that can't be told apart by zooming in (many at one birding spot, say) are listed.
        select({ kind: "cell", coords: marker.coords, z: Math.min(16, marker.z ?? Math.floor(zoom)), count: marker.count, query: latest.current.query });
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
      if (Date.now() - heldAt > 800) void choose(e.point);
    });

    setMap(map);
    return () => {
      open = false;
      cancelHold();
      setLanded(false);
      setMap(null);
    };
  }, [select]);

  useEffect(() => {
    if (map) return keepDrawn(map, () => showMe(map, me?.dot ? me.at : null));
  }, [map, me]);

  // The chosen place is ringed, and kept clear of its card (which covers half the map on a phone).
  const spot = selected?.coords;
  const chosen = selected?.kind === "several" ? selected.places[0] : selected;
  const place = chosen && "props" in chosen ? chosen : null;
  const pin = place ? PLACE_ICONS[place.kind] : chosen?.kind === "here" ? "pm-icon-spot" : undefined;
  useEffect(() => {
    if (map) return keepDrawn(map, () => showSelected(map, spot ?? null, pin));
  }, [map, spot, pin]);
  useEffect(() => {
    if (map) chooseAnimal(map, place && { layer: place.kind, props: place.props, coords: place.coords });
  }, [map, place]);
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
      .then(({ bbox }: { bbox: number[] }) => map.flyTo({ ...viewOf(map, corners(bbox), { edges: coveredEdges(map) }), duration: 1400 }))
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
  const flyTo = (box: number[]) => {
    setFiltersOpen(false);
    map?.flyTo({ ...viewOf(map, corners(box), { edges: coveredEdges(map) }), duration: 1800 });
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
    const goTo = (at: Point) => map && moveCloser(map, at, Math.max(map.getZoom(), 13));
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
      onFly={flyTo}
    />
  );
  const layersLabel = (
    <>
      <SlidersHorizontal className="size-4.5" aria-hidden />
      <span className="max-sm:sr-only low-map:sr-only">Filters</span>
      {filtersSet && <span className="size-2 rounded-full bg-accent max-sm:absolute max-sm:right-1.5 max-sm:top-1.5 low-map:absolute low-map:right-1.5 low-map:top-1.5" role="img" aria-label="(filters are on)" />}
    </>
  );
  const nearMe = (className: string) => (
    <ToolButton className={className} aria-expanded={Boolean(near)} onClick={() => (near && !selected && !routeTo ? setNear(null) : openNear())}>
      {locating ? <LoaderCircle className="size-4.5 animate-spin" aria-hidden /> : <MapPinned className="size-4.5 text-accent" aria-hidden />} <span className="low-map:sr-only">Near me</span>
    </ToolButton>
  );

  return (
    <div ref={rootRef} data-explore-map onKeyDown={onKeyDown} className={cn("relative flex h-full bg-background lg:overflow-hidden", className)}>
      {sidebar && (
        <aside className="hidden w-80 shrink-0 overflow-y-auto border-r border-border bg-surface p-4 lg:block xl:w-[340px]" aria-label="Map layers and filters">
          {panel}
        </aside>
      )}
      <div data-map-area className="relative min-w-0 flex-1">
        <MapCanvas
          className="absolute inset-x-0 bottom-[calc(var(--map-foot,0px)*-1)] top-0"
          onReady={onReady}
          center={initialView?.center}
          zoom={initialView?.zoom}
          basemaps
          rotate
          fullscreen={wide ? rootRef : undefined}
          edges={coveredEdges}
          onLocate={(p) => setMe({ at: rounded(p.lng, p.lat), dot: false })}
          ariaLabel="Map of animals and services in the Philippines"
        />
        <HoverLabel map={map} chosen={spot} />

        {/* The search row, and under it a switch for each layer wherever the sidebar doesn't have them. */}
        <div data-map-toolbar className="pointer-events-none absolute inset-x-0 top-0 z-20 flex flex-col gap-2 pt-2.5 low-map:flex-row low-map:flex-wrap">
          <div className="flex items-start gap-2 px-2.5 sm:pr-16 low-map:pr-0">
            <ToolButton className="relative sm:order-none order-2 max-sm:w-11 max-sm:justify-center max-sm:px-0 lg:hidden" aria-haspopup="dialog" onClick={() => setFiltersOpen(true)}>{layersLabel}</ToolButton>
            <ToolButton className="hidden lg:inline-flex" aria-expanded={sidebar} onClick={() => setSidebar((v) => !v)}>{layersLabel}</ToolButton>
            <PlaceSearch className="pointer-events-auto min-w-0 flex-1 sm:max-w-sm low-map:w-56" inputClassName="h-11 rounded-xl border-border shadow-md sm:h-10" placeholder="Search a place" keepPicked onSelect={goToPlace} />
            {nearMe("max-sm:hidden")}
          </div>
          <div className={cn("edge-fade pointer-events-auto [scrollbar-width:none] flex gap-2 overflow-x-auto px-2.5 pb-2 sm:mr-14 low-map:mr-14 low-map:min-w-0 low-map:flex-1 low-map:pl-0", cardOpen && "max-sm:hidden", sidebar && "lg:hidden")} role="group" aria-label="Layers">
            {nearMe("rounded-full! sm:hidden")}
            {LAYER_KEYS.map((key) => (
              <LayerChip key={key} layer={key} on={layers[key]} count={counts[key]} onToggle={() => setLayers({ ...layers, [key]: !layers[key] })} />
            ))}
          </div>
          <div className={cn("px-2.5 low-map:w-full", cardOpen && "max-sm:hidden low-map:hidden")}>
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
        "pointer-events-auto inline-flex h-11 shrink-0 items-center gap-2 rounded-xl border border-border bg-surface px-3 text-sm font-medium shadow-md transition-colors hover:bg-surface-muted aria-expanded:border-border-strong sm:h-10",
        className,
      )}
      {...props}
    />
  );
}

const inShort = new Intl.NumberFormat("en", { notation: "compact", maximumFractionDigits: 1 });

/** Shows or hides a layer, and tells what its marks look like and how many there are. */
function LayerChip({ layer, on, count, onToggle }: { layer: LayerKey; on: boolean; count?: number; onToggle: () => void }) {
  return (
    <button
      type="button"
      aria-pressed={on}
      onClick={onToggle}
      className={cn(
        "flex h-11 shrink-0 items-center gap-1.5 rounded-full border border-border pl-2 pr-3.5 text-sm font-medium shadow-md transition-[background-color,color,opacity] sm:h-10",
        on ? "bg-surface text-foreground" : "bg-surface-muted text-subtle-foreground [&_img]:opacity-40 [&_img]:grayscale",
      )}
    >
      <LayerIcon layer={layer} className={cn(!on && "opacity-40 grayscale")} />
      <span className={cn(!on && "line-through")}>{LAYER_SHORT[layer]}</span>
      {on && count !== undefined && <span className="tabular text-xs font-normal text-muted-foreground">{inShort.format(count)}</span>}
    </button>
  );
}

/** A line under the toolbar when there is something to say: what failed, why the map is empty, or that it is loading. */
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
            "pointer-events-auto flex w-fit items-center gap-1.5 rounded-full border border-border bg-surface px-3.5 py-2 text-xs shadow-md animate-fade-in",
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
