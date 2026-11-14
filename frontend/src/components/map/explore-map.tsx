"use client";

import type {
  ExpressionSpecification,
  GeoJSONSource,
  Map as MapLibre,
  MapLayerMouseEvent,
  MapMouseEvent,
  MapTouchEvent,
  VectorTileSource,
} from "maplibre-gl";
import { Dialog as D } from "radix-ui";
import { Layers, LocateFixed, RotateCcw, ShieldAlert, X } from "lucide-react";
import { useCallback, useEffect, useMemo, useRef, useState, useSyncExternalStore, type ReactNode } from "react";
import { AreaSelect, type AreaValue } from "@/components/forms/area-select";
import { PlaceSearch, SpeciesSearch } from "@/components/forms/combobox";
import { Button } from "@/components/ui/button";
import { Select } from "@/components/ui/form-controls";
import { Switch } from "@/components/ui/switch";
import { IUCN_LABELS } from "@pawmap/shared/constants";
import { toast } from "@/utils/toast";
import { cn } from "@/utils";
import { Directions, formatDistance, type RouteTarget } from "./directions";
import { FeatureDetails, type Selection } from "./feature-details";
import { iconDataUrl, LAYER_COLORS, LEGEND_ICON } from "./icons";
import { locationError, MapCanvas } from "./map-canvas";

export type LayerKey = "observations" | "rescues" | "lostfound" | "shelters" | "services";
type GeoLayer = Exclude<LayerKey, "observations">;
const GEO_LAYERS: GeoLayer[] = ["rescues", "lostfound", "shelters", "services"];

const LAYER_META: Record<LayerKey, { label: string; hint: string }> = {
  observations: { label: "Wildlife records", hint: "Sightings and specimens from open datasets" },
  rescues: { label: "Rescue cases", hint: "Active and recently resolved, approximate locations" },
  lostfound: { label: "Lost and found pets", hint: "Approximate locations" },
  shelters: { label: "Shelters and rescue groups", hint: "" },
  services: { label: "Veterinary services", hint: "" },
};

const GROUP_LAYERS: Record<LayerKey, string[]> = {
  observations: ["pm-obs-clusters", "pm-obs-count", "pm-obs-points"],
  rescues: ["pm-rescues-clusters", "pm-rescues-count", "pm-rescues-points"],
  lostfound: ["pm-lostfound-clusters", "pm-lostfound-count", "pm-lostfound-points"],
  shelters: ["pm-shelters-points"],
  services: ["pm-services-clusters", "pm-services-count", "pm-services-points"],
};

/** Report statuses grouped the way people think about them. */
const RESCUE_GROUPS = [
  { id: "waiting", label: "Waiting for help", statuses: ["pending", "approved", "assigned"] },
  { id: "underway", label: "Rescue under way", statuses: ["accepted", "in_progress"] },
  { id: "closed", label: "Resolved", statuses: ["resolved", "unable_to_locate"] },
] as const;

type Show = { rescues: string[]; lostfound: string[]; verifiedShelters: boolean; verifiedServices: boolean };
const SHOW_ALL: Show = { rescues: RESCUE_GROUPS.map((g) => g.id), lostfound: ["lost", "found"], verifiedShelters: false, verifiedServices: false };

function keep(layer: GeoLayer, p: Record<string, unknown>, show: Show) {
  if (layer === "rescues") {
    const group = RESCUE_GROUPS.find((g) => (g.statuses as readonly string[]).includes(String(p.status)));
    return !group || show.rescues.includes(group.id);
  }
  if (layer === "lostfound") return show.lostfound.includes(String(p.kind));
  if (layer === "shelters") return !show.verifiedShelters || Boolean(p.verified);
  return !show.verifiedServices || Boolean(p.verified);
}

/** What identifies a place across reloads, so an open details card can follow its changes. */
const identity = (layer: GeoLayer, p: Record<string, unknown>) => String(layer === "rescues" ? p.ref : layer === "lostfound" ? p.id : p.slug);

type ObsFilters = { category: string; iucn: string; from: string; to: string; species: { id: number; label: string } | null };
const EMPTY_FILTERS: ObsFilters = { category: "", iucn: "", from: "", to: "", species: null };
const EMPTY_AREA: AreaValue = { region: "", province: "", city: "", barangay: "" };

const countLabel: ExpressionSpecification = [
  "case",
  [">=", ["get", "count"], 1000],
  ["concat", ["to-string", ["/", ["round", ["/", ["get", "count"], 100]], 10]], "k"],
  ["to-string", ["get", "count"]],
];
const pointCountLabel: ExpressionSpecification = ["to-string", ["get", "point_count"]];

function obsQuery(f: ObsFilters, area: AreaValue, precise: boolean) {
  const qs = new URLSearchParams();
  if (f.category) qs.set("category", f.category);
  if (f.iucn) qs.set("iucn", f.iucn);
  if (f.from) qs.set("from", f.from);
  if (f.to) qs.set("to", f.to);
  if (f.species) qs.set("species", String(f.species.id));
  if (area.region) qs.set("region", area.region);
  if (area.province) qs.set("province", area.province);
  if (precise) qs.set("precise", "1");
  return qs.toString();
}

type Near = { lng: number; lat: number; distance: number; props: Record<string, unknown> };
type NearResult = { shelters: Near[]; services: Near[]; rescues: Near[] };

export function ExploreMap({
  categories,
  initialLayers,
  initialSpecies,
  initialView,
  precise = false,
  className,
  renderObservationActions,
  defaultOpenPanel = true,
}: {
  categories: { id: number; name: string }[];
  initialLayers?: Partial<Record<LayerKey, boolean>>;
  initialSpecies?: { id: number; label: string } | null;
  /** Where the map opens (e.g. the spot clicked on a preview map); the whole country otherwise. */
  initialView?: { center: [number, number]; zoom: number };
  precise?: boolean;
  className?: string;
  renderObservationActions?: (id: string, refresh: () => void) => ReactNode;
  defaultOpenPanel?: boolean;
}) {
  const rootRef = useRef<HTMLDivElement>(null);
  const mapRef = useRef<MapLibre | null>(null);
  // The map in state, for rendering (the ref is for map event handlers).
  const [map, setMap] = useState<MapLibre | null>(null);
  const [ready, setReady] = useState(false);
  const [layers, setLayers] = useState<Record<LayerKey, boolean>>({
    observations: true, rescues: true, lostfound: true, shelters: true, services: true, ...initialLayers,
  });
  const [filters, setFilters] = useState<ObsFilters>({ ...EMPTY_FILTERS, species: initialSpecies ?? null });
  const [area, setArea] = useState<AreaValue>(EMPTY_AREA);
  const [show, setShow] = useState<Show>(SHOW_ALL);
  const [counts, setCounts] = useState<Partial<Record<LayerKey, number>>>({});
  const [selected, setSelected] = useState<Selection | null>(null);
  const [routeTo, setRouteTo] = useState<RouteTarget | null>(null);
  const [panelOpen, setPanelOpen] = useState(false);
  const [desktopPanel, setDesktopPanel] = useState(defaultOpenPanel);
  const [live, setLive] = useState<"connecting" | "live" | "reconnecting">("connecting");
  const [updatedAt, setUpdatedAt] = useState(0);
  const [justUpdated, setJustUpdated] = useState(false);
  const [userPos, setUserPos] = useState<[number, number] | null>(null);
  const [locating, setLocating] = useState(false);
  const [locationProblem, setLocationProblem] = useState<string | null>(null);
  const [nearOpen, setNearOpen] = useState(false);
  const [near, setNear] = useState<{ key: string; data: NearResult | null } | null>(null);
  // Bumped after an admin edits a record so tiles are re-rendered without the cache.
  const [tileVersion, setTileVersion] = useState(0);
  const query = useMemo(() => {
    const q = obsQuery(filters, area, precise);
    return tileVersion ? `${q}${q ? "&" : ""}fresh=${tileVersion}` : q;
  }, [filters, area, precise, tileVersion]);
  // Map handlers are registered once; they read current values from refs.
  const queryRef = useRef(query);
  const showRef = useRef(show);
  const provinceRef = useRef(area.province);
  const raw = useRef<Partial<Record<GeoLayer, GeoJSON.FeatureCollection>>>({});
  useEffect(() => {
    queryRef.current = query;
    showRef.current = show;
    provinceRef.current = area.province;
  }, [query, show, area.province]);

  const tileUrl = useCallback(
    (q: string) => `${window.location.origin}/api/tiles/observations/{z}/{x}/{y}${q ? `?${q}` : ""}`,
    [],
  );

  // Markers start transparent and fade in the first time their data arrives.
  const revealed = useRef(new Set<string>());
  const reveal = useCallback((layer: GeoLayer | "observations") => {
    const map = mapRef.current;
    if (!map || revealed.current.has(layer)) return;
    revealed.current.add(layer);
    const show = (id: string, prop: "circle-opacity" | "circle-stroke-opacity" | "text-opacity" | "icon-opacity", value = 1) => {
      if (map.getLayer(id)) map.setPaintProperty(id, prop, value);
    };
    if (layer === "observations") {
      show("pm-obs-clusters", "circle-opacity", 0.85);
      show("pm-obs-clusters", "circle-stroke-opacity");
      show("pm-obs-count", "text-opacity");
    } else if (layer === "shelters") {
      show("pm-shelters-points", "icon-opacity");
    } else {
      show(`pm-${layer}-clusters`, "circle-opacity");
      show(`pm-${layer}-clusters`, "circle-stroke-opacity");
      show(`pm-${layer}-count`, "text-opacity");
      show(`pm-${layer}-points`, "icon-opacity");
    }
  }, []);

  /** Shows a layer's loaded features that pass the status filters. */
  const applyLayer = useCallback((layer: GeoLayer) => {
    const map = mapRef.current;
    const fc = raw.current[layer];
    if (!map || !fc) return;
    const features = fc.features.filter((f) => keep(layer, f.properties ?? {}, showRef.current));
    (map.getSource(`pm-${layer}`) as GeoJSONSource | undefined)?.setData({ type: "FeatureCollection", features });
    reveal(layer);
    setCounts((c) => ({ ...c, [layer]: features.length }));
  }, [reveal]);

  const loadGeoJson = useCallback(
    async (layer: GeoLayer, province: string, fromLive = false) => {
      if (!mapRef.current) return;
      try {
        const qs = new URLSearchParams();
        if (province) qs.set("province", province);
        if (precise && layer === "rescues") qs.set("scope", "open");
        const res = await fetch(`/api/map/${layer}?${qs}`, fromLive ? { cache: "no-store" } : undefined);
        if (!res.ok) throw new Error(String(res.status));
        const data = (await res.json()) as GeoJSON.FeatureCollection;
        raw.current[layer] = data;
        applyLayer(layer);
        // An open details card follows changes to its place (e.g. a new report status).
        setSelected((s) => {
          if (!s || s.kind !== layer) return s;
          const id = identity(layer, s.props);
          const match = data.features.find((f) => identity(layer, f.properties ?? {}) === id);
          return match ? { ...s, props: match.properties ?? {}, coords: (match.geometry as GeoJSON.Point).coordinates as [number, number] } : s;
        });
        if (fromLive) {
          setUpdatedAt(Date.now());
          setJustUpdated(true);
        }
      } catch {
        if (!fromLive) toast.error(`Couldn't load ${LAYER_META[layer].label.toLowerCase()}.`, { description: "The rest of the map still works. Try again in a moment." });
      }
    },
    [precise, applyLayer],
  );

  const mark = useCallback((coords: [number, number] | null) => {
    const src = mapRef.current?.getSource("pm-selected") as GeoJSONSource | undefined;
    src?.setData(coords ? { type: "Feature", geometry: { type: "Point", coordinates: coords }, properties: {} } : { type: "FeatureCollection", features: [] });
  }, []);

  const select = useCallback((s: Selection | null) => {
    setRouteTo(null);
    setSelected(s);
  }, []);

  // The ring follows the selected place (records and record lists set it where clicked).
  useEffect(() => {
    if (!ready) return;
    if (!selected) mark(null);
    else if ("coords" in selected) mark(selected.coords);
  }, [ready, selected, mark]);

  const onReady = useCallback(
    (map: MapLibre) => {
      mapRef.current = map;
      const blue = LAYER_COLORS.observations;
      const fade = { duration: window.matchMedia("(prefers-reduced-motion: reduce)").matches ? 0 : 400, delay: 0 };

      map.addSource("pm-observations", { type: "vector", tiles: [tileUrl(obsQuery(filters, area, precise))], minzoom: 3, maxzoom: 16, attribution: "Records: GBIF.org" });
      map.addLayer({
        id: "pm-obs-clusters", type: "circle", source: "pm-observations", "source-layer": "observations",
        filter: [">", ["get", "count"], 1],
        paint: {
          "circle-color": blue,
          "circle-opacity": 0,
          "circle-opacity-transition": fade,
          "circle-radius": ["step", ["get", "count"], 10, 10, 12.5, 100, 15.5, 1000, 19, 5000, 22],
          "circle-stroke-width": 2,
          "circle-stroke-color": "#ffffff",
          "circle-stroke-opacity": 0,
          "circle-stroke-opacity-transition": fade,
        },
      });
      map.addLayer({
        id: "pm-obs-count", type: "symbol", source: "pm-observations", "source-layer": "observations",
        filter: [">", ["get", "count"], 1],
        layout: { "text-field": countLabel, "text-font": ["Noto Sans Bold"], "text-size": 11, "text-allow-overlap": true },
        paint: { "text-color": "#ffffff", "text-opacity": 0, "text-opacity-transition": fade },
      });
      map.addLayer({
        id: "pm-obs-points", type: "circle", source: "pm-observations", "source-layer": "observations",
        filter: ["==", ["get", "count"], 1],
        paint: {
          "circle-color": blue,
          "circle-opacity": ["case", ["==", ["get", "sensitive"], true], 0.25, 0.9],
          "circle-radius": ["interpolate", ["linear"], ["zoom"], 5, 4, 12, 5.5, 16, 7],
          "circle-stroke-width": ["case", ["==", ["get", "sensitive"], true], 2, 1.5],
          "circle-stroke-color": ["case", ["==", ["get", "sensitive"], true], blue, "#ffffff"],
        },
      });

      const geo = (layer: Exclude<GeoLayer, "shelters">, icon: string, color: string) => {
        map.addSource(`pm-${layer}`, { type: "geojson", data: { type: "FeatureCollection", features: [] }, cluster: true, clusterRadius: 38, clusterMaxZoom: 13 });
        map.addLayer({
          id: `pm-${layer}-clusters`, type: "circle", source: `pm-${layer}`, filter: ["has", "point_count"],
          paint: {
            "circle-color": color,
            "circle-radius": ["step", ["get", "point_count"], 12, 10, 15, 50, 19],
            "circle-stroke-width": 2,
            "circle-stroke-color": "#ffffff",
            "circle-opacity": 0,
            "circle-opacity-transition": fade,
            "circle-stroke-opacity": 0,
            "circle-stroke-opacity-transition": fade,
          },
        });
        map.addLayer({
          id: `pm-${layer}-count`, type: "symbol", source: `pm-${layer}`, filter: ["has", "point_count"],
          layout: { "text-field": pointCountLabel, "text-font": ["Noto Sans Bold"], "text-size": 11, "text-allow-overlap": true },
          paint: { "text-color": "#ffffff", "text-opacity": 0, "text-opacity-transition": fade },
        });
        map.addLayer({
          id: `pm-${layer}-points`, type: "symbol", source: `pm-${layer}`, filter: ["!", ["has", "point_count"]],
          layout: { "icon-image": icon, "icon-allow-overlap": true, "icon-size": 1 },
          paint: { "icon-opacity": 0, "icon-opacity-transition": fade },
        });
      };
      geo("services", "pm-icon-service", LAYER_COLORS.services);
      geo("lostfound", "pm-icon-lost", LAYER_COLORS.lostfound);
      geo("rescues", "pm-icon-rescue", LAYER_COLORS.rescues);
      map.addSource("pm-shelters", { type: "geojson", data: { type: "FeatureCollection", features: [] } });
      map.addLayer({
        id: "pm-shelters-points", type: "symbol", source: "pm-shelters",
        layout: { "icon-image": "pm-icon-shelter", "icon-allow-overlap": true },
        paint: { "icon-opacity": 0, "icon-opacity-transition": fade },
      });
      // Wildlife clusters fade in once their first tiles have loaded.
      const onTiles = (e: { sourceId?: string; isSourceLoaded?: boolean }) => {
        if (e.sourceId !== "pm-observations" || !e.isSourceLoaded) return;
        map.off("sourcedata", onTiles);
        reveal("observations");
      };
      map.on("sourcedata", onTiles);

      // The viewer's position (from "Near me" or directions).
      map.addSource("pm-me", { type: "geojson", data: { type: "FeatureCollection", features: [] } });
      map.addLayer({ id: "pm-me-halo", type: "circle", source: "pm-me", paint: { "circle-radius": 16, "circle-color": "#2a78d6", "circle-opacity": 0.18 } });
      map.addLayer({ id: "pm-me-dot", type: "circle", source: "pm-me", paint: { "circle-radius": 7, "circle-color": "#2a78d6", "circle-stroke-width": 2.5, "circle-stroke-color": "#ffffff" } });

      map.addSource("pm-selected", { type: "geojson", data: { type: "FeatureCollection", features: [] } });
      map.addLayer({
        id: "pm-selected-ring", type: "circle", source: "pm-selected",
        paint: { "circle-radius": 17, "circle-color": "rgba(0,0,0,0)", "circle-stroke-width": 3, "circle-stroke-color": "#1c1b19", "circle-stroke-opacity": 0.75 },
      });

      const pointer = () => (map.getCanvas().style.cursor = "pointer");
      const reset = () => (map.getCanvas().style.cursor = "");
      const clickable = ["pm-obs-clusters", "pm-obs-points", "pm-rescues-clusters", "pm-rescues-points", "pm-lostfound-clusters", "pm-lostfound-points", "pm-services-clusters", "pm-services-points", "pm-shelters-points"];
      for (const id of clickable) {
        map.on("mouseenter", id, pointer);
        map.on("mouseleave", id, reset);
      }

      map.on("click", "pm-obs-clusters", (e: MapLayerMouseEvent) => {
        const f = e.features?.[0];
        if (!f) return;
        const zoom = map.getZoom();
        if (zoom >= 14.5) {
          // Can't split further (e.g. many records at one hotspot): list them instead.
          setRouteTo(null);
          mark([e.lngLat.lng, e.lngLat.lat]);
          setSelected({ kind: "cell", lng: e.lngLat.lng, lat: e.lngLat.lat, z: Math.min(16, Math.floor(zoom)), count: Number(f.properties.count), query: queryRef.current });
          return;
        }
        map.easeTo({ center: e.lngLat, zoom: Math.min(zoom + 2.5, 16) });
      });
      map.on("click", "pm-obs-points", (e) => {
        const f = e.features?.[0];
        if (!f?.properties?.id) return;
        setRouteTo(null);
        mark([e.lngLat.lng, e.lngLat.lat]);
        setSelected({ kind: "observation", id: String(f.properties.id) });
      });
      for (const layer of ["rescues", "lostfound", "services"] as const) {
        map.on("click", `pm-${layer}-clusters`, async (e) => {
          const f = e.features?.[0];
          if (!f) return;
          const src = map.getSource(`pm-${layer}`) as GeoJSONSource;
          const zoom = await src.getClusterExpansionZoom(f.properties.cluster_id as number);
          map.easeTo({ center: (f.geometry as GeoJSON.Point).coordinates as [number, number], zoom: zoom + 0.5 });
        });
        map.on("click", `pm-${layer}-points`, (e) => {
          const f = e.features?.[0];
          if (!f) return;
          select({ kind: layer, props: f.properties as Record<string, unknown>, coords: (f.geometry as GeoJSON.Point).coordinates as [number, number] });
        });
      }
      map.on("click", "pm-shelters-points", (e) => {
        const f = e.features?.[0];
        if (!f) return;
        select({ kind: "shelters", props: f.properties as Record<string, unknown>, coords: (f.geometry as GeoJSON.Point).coordinates as [number, number] });
      });

      // Right-click, or press and hold on a touch screen, drops a pin with its address.
      const dropPin = (lng: number, lat: number) => select({ kind: "here", coords: [Number(lng.toFixed(6)), Number(lat.toFixed(6))] });
      map.on("contextmenu", (e: MapMouseEvent) => {
        e.preventDefault();
        dropPin(e.lngLat.lng, e.lngLat.lat);
      });
      let hold: number | undefined;
      let start: { x: number; y: number } | null = null;
      const cancelHold = () => {
        window.clearTimeout(hold);
        start = null;
      };
      map.on("touchstart", (e: MapTouchEvent) => {
        cancelHold();
        if (e.originalEvent.touches.length !== 1) return;
        start = { x: e.point.x, y: e.point.y };
        const { lng, lat } = e.lngLat;
        hold = window.setTimeout(() => dropPin(lng, lat), 550);
      });
      map.on("touchmove", (e: MapTouchEvent) => {
        if (start && Math.hypot(e.point.x - start.x, e.point.y - start.y) > 10) cancelHold();
      });
      map.on("touchend", cancelHold);
      map.on("touchcancel", cancelHold);

      setMap(map);
      setReady(true);
    },
    // Initial filters only; later changes go through setTiles below.
    // eslint-disable-next-line react-hooks/exhaustive-deps
    [],
  );

  // Load GeoJSON layers once ready and whenever the area changes.
  useEffect(() => {
    if (!ready) return;
    // loadGeoJson only sets state after its fetch resolves.
    // eslint-disable-next-line react-hooks/set-state-in-effect
    for (const layer of GEO_LAYERS) loadGeoJson(layer, area.province);
  }, [ready, area.province, loadGeoJson]);

  // Status filters re-apply to the loaded data.
  useEffect(() => {
    if (!ready) return;
    for (const layer of GEO_LAYERS) applyLayer(layer);
  }, [ready, show, applyLayer]);

  // Live updates: the server names each layer that changed; reload just that one.
  useEffect(() => {
    if (!ready) return;
    const timers: Partial<Record<GeoLayer, number>> = {};
    const es = new EventSource("/api/map/stream");
    es.addEventListener("ready", () => setLive("live"));
    es.addEventListener("change", (ev) => {
      try {
        const { layer } = JSON.parse((ev as MessageEvent).data) as { layer: GeoLayer };
        if (!GEO_LAYERS.includes(layer)) return;
        window.clearTimeout(timers[layer]);
        timers[layer] = window.setTimeout(() => loadGeoJson(layer, provinceRef.current, true), 600);
      } catch {
        // ignore malformed events
      }
    });
    es.onerror = () => setLive("reconnecting"); // EventSource reconnects by itself
    return () => {
      es.close();
      for (const t of Object.values(timers)) window.clearTimeout(t);
    };
  }, [ready, loadGeoJson]);

  // "Map updated" shows for a few seconds after each live reload.
  useEffect(() => {
    if (!justUpdated) return;
    const t = window.setTimeout(() => setJustUpdated(false), 3500);
    return () => window.clearTimeout(t);
  }, [justUpdated, updatedAt]);

  // Observation filters: swap tile URLs in place and refresh the count.
  useEffect(() => {
    if (!ready) return;
    const map = mapRef.current!;
    (map.getSource("pm-observations") as VectorTileSource | undefined)?.setTiles([tileUrl(query)]);
    let alive = true;
    fetch(`/api/map/observations/count?${query}`)
      .then((r) => (r.ok ? r.json() : Promise.reject()))
      .then((d: { count: number }) => alive && setCounts((c) => ({ ...c, observations: d.count })))
      .catch(() => {});
    return () => {
      alive = false;
    };
  }, [ready, query, tileUrl]);

  // Layer visibility.
  useEffect(() => {
    if (!ready) return;
    const map = mapRef.current!;
    for (const key of Object.keys(GROUP_LAYERS) as LayerKey[]) {
      for (const id of GROUP_LAYERS[key]) {
        if (map.getLayer(id)) map.setLayoutProperty(id, "visibility", layers[key] ? "visible" : "none");
      }
    }
  }, [ready, layers]);

  // Fit the map to the chosen area.
  useEffect(() => {
    if (!ready) return;
    const level = area.province ? "province" : area.region ? "region" : null;
    if (!level) return;
    const code = area.province || area.region;
    fetch(`/api/geo?op=bounds&level=${level}&code=${code}`)
      .then((r) => (r.ok ? r.json() : Promise.reject()))
      .then((d: { bbox: [number, number, number, number] }) =>
        mapRef.current?.fitBounds([[d.bbox[0], d.bbox[1]], [d.bbox[2], d.bbox[3]]], { padding: 40, duration: 700 }),
      )
      .catch(() => {});
  }, [ready, area.region, area.province]);

  // The viewer's position dot.
  useEffect(() => {
    if (!ready) return;
    (mapRef.current?.getSource("pm-me") as GeoJSONSource | undefined)?.setData(
      userPos ? { type: "Feature", geometry: { type: "Point", coordinates: userPos }, properties: {} } : { type: "FeatureCollection", features: [] },
    );
  }, [ready, userPos]);

  const requestPosition = useCallback(() => {
    if (!("geolocation" in navigator)) {
      setLocationProblem("Your browser can't share its location.");
      return;
    }
    setLocating(true);
    setLocationProblem(null);
    navigator.geolocation.getCurrentPosition(
      (p) => {
        setLocating(false);
        setUserPos([Number(p.coords.longitude.toFixed(6)), Number(p.coords.latitude.toFixed(6))]);
      },
      (err) => {
        setLocating(false);
        locationError(err);
        setLocationProblem(err.code === 1 ? "Location access is blocked." : "Your location isn't available right now.");
      },
      { enableHighAccuracy: true, timeout: 12_000, maximumAge: 60_000 },
    );
  }, []);

  // "Near me": the closest places to the viewer, nearest first.
  const nearKey = nearOpen && userPos ? userPos.join(",") : null;
  useEffect(() => {
    if (!nearKey) return;
    let alive = true;
    const [lng, lat] = nearKey.split(",");
    fetch(`/api/map/nearest?lat=${lat}&lng=${lng}&limit=4`)
      .then((r) => (r.ok ? r.json() : Promise.reject()))
      .then((d: NearResult) => alive && setNear({ key: nearKey, data: d }))
      .catch(() => alive && setNear({ key: nearKey, data: null }));
    return () => {
      alive = false;
    };
  }, [nearKey]);
  const nearResult = near && near.key === nearKey ? near : null;

  const openNear = () => {
    setNearOpen(true);
    if (!userPos) requestPosition();
  };
  // Show the viewer's surroundings once their position is known.
  useEffect(() => {
    if (map && nearOpen && userPos) map.flyTo({ center: userPos, zoom: Math.max(map.getZoom(), 13), duration: 800 });
  }, [map, nearOpen, userPos]);

  const pickNear = (kind: "shelters" | "services" | "rescues", n: Near) => {
    setNearOpen(false);
    select({ kind, props: n.props, coords: [n.lng, n.lat] });
    map?.flyTo({ center: [n.lng, n.lat], zoom: Math.max(map.getZoom(), 15), duration: 900 });
  };

  const filtersActive = Boolean(filters.category || filters.iucn || filters.from || filters.to || filters.species || area.region);
  const showActive = show.rescues.length < RESCUE_GROUPS.length || show.lostfound.length < 2 || show.verifiedShelters || show.verifiedServices;
  const years = useMemo(() => {
    const now = new Date().getFullYear();
    return Array.from({ length: now - 1979 }, (_, i) => String(now - i));
  }, []);

  const toggleIn = (list: string[], id: string) => (list.includes(id) ? list.filter((x) => x !== id) : [...list, id]);

  const subFilters: Partial<Record<LayerKey, ReactNode>> = {
    rescues: (
      <div className="flex flex-wrap gap-1.5">
        {RESCUE_GROUPS.map((g) => (
          <Chip key={g.id} on={show.rescues.includes(g.id)} onClick={() => setShow((s) => ({ ...s, rescues: toggleIn(s.rescues, g.id) }))}>{g.label}</Chip>
        ))}
      </div>
    ),
    lostfound: (
      <div className="flex flex-wrap gap-1.5">
        <Chip on={show.lostfound.includes("lost")} onClick={() => setShow((s) => ({ ...s, lostfound: toggleIn(s.lostfound, "lost") }))}>Lost</Chip>
        <Chip on={show.lostfound.includes("found")} onClick={() => setShow((s) => ({ ...s, lostfound: toggleIn(s.lostfound, "found") }))}>Found</Chip>
      </div>
    ),
    shelters: (
      <Chip on={show.verifiedShelters} onClick={() => setShow((s) => ({ ...s, verifiedShelters: !s.verifiedShelters }))}>Verified only</Chip>
    ),
    services: (
      <Chip on={show.verifiedServices} onClick={() => setShow((s) => ({ ...s, verifiedServices: !s.verifiedServices }))}>Verified only</Chip>
    ),
  };

  const panel = (
    <div className="space-y-6">
      <section>
        <h2 className="mb-2 flex items-center justify-between text-xs font-semibold uppercase tracking-wide text-subtle-foreground">
          Layers
          <span className="flex items-center gap-1.5 font-normal normal-case tracking-normal" title="The map updates as reports and listings change">
            <span className={cn("size-1.5 rounded-full", live === "live" ? "bg-success" : "animate-shimmer bg-warning")} aria-hidden />
            {live === "live" ? "Live" : live === "connecting" ? "Connecting" : "Reconnecting"}
          </span>
        </h2>
        <ul className="space-y-1">
          {(Object.keys(LAYER_META) as LayerKey[]).map((key) => (
            <li key={key}>
              <label className="flex cursor-pointer items-center gap-3 rounded-md px-2 py-1.5 hover:bg-surface-muted">
                {key === "observations" ? (
                  <span className="flex size-5 items-center justify-center" aria-hidden>
                    <span className="size-3.5 rounded-full border-2 border-white shadow-[0_0_0_1px_rgba(0,0,0,.08)]" style={{ background: LAYER_COLORS.observations }} />
                  </span>
                ) : (
                  <LegendIcon id={LEGEND_ICON[key]} />
                )}
                <span className="min-w-0 flex-1">
                  <span className="block text-sm">{LAYER_META[key].label}</span>
                  {LAYER_META[key].hint && <span className="block text-xs text-subtle-foreground">{LAYER_META[key].hint}</span>}
                </span>
                <span className="tabular text-xs text-muted-foreground">{counts[key]?.toLocaleString() ?? "…"}</span>
                <Switch checked={layers[key]} onCheckedChange={(v) => setLayers((l) => ({ ...l, [key]: v }))} aria-label={`Show ${LAYER_META[key].label}`} />
              </label>
              {layers[key] && subFilters[key] && <div className="mb-1 ml-10 mt-0.5">{subFilters[key]}</div>}
            </li>
          ))}
        </ul>
      </section>

      <section>
        <h2 className="mb-2 text-xs font-semibold uppercase tracking-wide text-subtle-foreground">Area</h2>
        <AreaSelect value={area} onChange={setArea} depth="province" compact />
      </section>

      <section className={cn(!layers.observations && "pointer-events-none opacity-50")} inert={!layers.observations}>
        <h2 className="mb-2 text-xs font-semibold uppercase tracking-wide text-subtle-foreground">Wildlife record filters</h2>
        <div className="space-y-2">
          <SpeciesSearch
            selected={filters.species?.label}
            onSelect={(s) => setFilters((f) => ({ ...f, species: { id: s.id, label: s.common_name ?? s.scientific_name } }))}
            onClear={() => setFilters((f) => ({ ...f, species: null }))}
          />
          <Select aria-label="Animal category" value={filters.category} onChange={(e) => setFilters((f) => ({ ...f, category: e.target.value }))}>
            <option value="">All categories</option>
            {categories.map((c) => <option key={c.id} value={c.id}>{c.name}</option>)}
          </Select>
          <Select aria-label="Conservation status" value={filters.iucn} onChange={(e) => setFilters((f) => ({ ...f, iucn: e.target.value }))}>
            <option value="">Any conservation status</option>
            <option value="threatened">Threatened (CR, EN, VU)</option>
            {(["CR", "EN", "VU", "NT", "LC", "DD"] as const).map((k) => <option key={k} value={k}>{IUCN_LABELS[k]}</option>)}
          </Select>
          <div className="grid grid-cols-2 gap-2">
            <Select aria-label="From year" value={filters.from} onChange={(e) => setFilters((f) => ({ ...f, from: e.target.value }))}>
              <option value="">From any year</option>
              {years.map((y) => <option key={y} value={y}>{y}</option>)}
            </Select>
            <Select aria-label="To year" value={filters.to} onChange={(e) => setFilters((f) => ({ ...f, to: e.target.value }))}>
              <option value="">To present</option>
              {years.map((y) => <option key={y} value={y}>{y}</option>)}
            </Select>
          </div>
        </div>
        {!precise && (
          <p className="mt-3 flex gap-2 text-xs text-muted-foreground">
            <ShieldAlert className="mt-px size-3.5 shrink-0" aria-hidden />
            Locations of endangered species are generalized to protect them from poaching. Hollow dots mark generalized records.
          </p>
        )}
      </section>

      <p className="text-xs text-subtle-foreground">Tip: right-click the map (or press and hold on a phone) to drop a pin, see its address and get directions.</p>

      {(filtersActive || showActive) && (
        <Button variant="secondary" size="sm" className="w-full" onClick={() => { setFilters(EMPTY_FILTERS); setArea(EMPTY_AREA); setShow(SHOW_ALL); }}>
          <RotateCcw /> Reset filters
        </Button>
      )}
    </div>
  );

  const nearGroups: { kind: "services" | "shelters" | "rescues"; title: string }[] = [
    { kind: "services", title: "Veterinary services" },
    { kind: "shelters", title: "Shelters and rescue groups" },
    { kind: "rescues", title: "Open rescue cases" },
  ];

  return (
    <div ref={rootRef} className={cn("relative flex h-full overflow-hidden bg-background", className)}>
      {desktopPanel && (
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
          fullscreen={rootRef}
          onLocate={(p) => setUserPos([Number(p.lng.toFixed(6)), Number(p.lat.toFixed(6))])}
          ariaLabel="Map of animals and services in the Philippines"
        />

        <div className="pointer-events-none absolute inset-x-3 top-3 z-10 flex items-start gap-2 pr-12">
          <button
            onClick={() => (window.matchMedia("(min-width: 1024px)").matches ? setDesktopPanel((v) => !v) : setPanelOpen(true))}
            className="pointer-events-auto inline-flex h-9 shrink-0 items-center gap-2 rounded-md border border-border bg-surface px-3 text-sm shadow-md hover:bg-surface-muted"
            aria-label="Layers and filters"
          >
            <Layers className="size-4" />
            <span className="hidden sm:inline">Layers</span>
            {(filtersActive || showActive) && <span className="size-1.5 rounded-full bg-accent" aria-label="Filters active" />}
          </button>
          <PlaceSearch
            className="pointer-events-auto w-full max-w-xs"
            onSelect={(p) => {
              map?.flyTo({ center: [p.lng, p.lat], zoom: p.kind === "place" ? 17 : p.kind === "barangay" ? 15 : 12, duration: 900 });
              if (p.kind === "place") select({ kind: "here", coords: [p.lng, p.lat] });
            }}
          />
          <button
            onClick={openNear}
            className={cn(
              "pointer-events-auto inline-flex h-9 shrink-0 items-center gap-2 rounded-md border border-border bg-surface px-3 text-sm shadow-md hover:bg-surface-muted",
              nearOpen && "border-primary/40 bg-primary-soft text-primary-soft-foreground",
            )}
            aria-label="Places near me"
            aria-expanded={nearOpen}
          >
            <LocateFixed className={cn("size-4", locating && "animate-shimmer")} />
            <span className="hidden md:inline">Near me</span>
          </button>
          {justUpdated && (
            <span className="pointer-events-none hidden h-9 items-center gap-1.5 rounded-md bg-success-soft px-3 text-xs font-medium text-success-foreground shadow-md animate-fade-in sm:inline-flex" role="status">
              <span className="size-1.5 rounded-full bg-success" aria-hidden /> Map updated
            </span>
          )}
        </div>

        {nearOpen && (
          <div className="absolute left-3 right-3 top-14 z-10 max-h-[55dvh] overflow-y-auto rounded-xl border border-border bg-surface shadow-lg animate-fade-up sm:right-auto sm:w-[360px]" role="dialog" aria-label="Places near you">
            <div className="sticky top-0 flex items-center justify-between border-b border-border bg-surface px-4 py-3">
              <h3 className="text-sm font-semibold">Near you</h3>
              <button onClick={() => setNearOpen(false)} className="-mr-1 rounded-md p-1 text-subtle-foreground hover:bg-surface-muted hover:text-foreground" aria-label="Close">
                <X className="size-4" />
              </button>
            </div>
            <div className="px-2 py-2">
              {!userPos ? (
                <p className="px-2 py-3 text-sm text-muted-foreground">
                  {locationProblem ? (
                    <>
                      {locationProblem}{" "}
                      <button className="font-medium text-primary hover:underline" onClick={requestPosition}>Try again</button>
                    </>
                  ) : (
                    "Finding your location…"
                  )}
                </p>
              ) : !nearResult ? (
                <p className="px-2 py-3 text-sm text-muted-foreground">Looking for the closest places…</p>
              ) : !nearResult.data ? (
                <p className="px-2 py-3 text-sm text-muted-foreground">Nearby places couldn&apos;t be loaded. Try again in a moment.</p>
              ) : (
                nearGroups.map((g) => {
                  const items = nearResult.data![g.kind];
                  if (!items.length) return null;
                  return (
                    <section key={g.kind} className="mb-2">
                      <h4 className="px-2 py-1 text-xs font-semibold uppercase tracking-wide text-subtle-foreground">{g.title}</h4>
                      <ul>
                        {items.map((n, i) => (
                          <li key={i}>
                            <button onClick={() => pickNear(g.kind, n)} className="flex w-full items-center justify-between gap-3 rounded-md px-2 py-2 text-left hover:bg-surface-muted">
                              <span className="min-w-0">
                                <span className="block truncate text-sm">{String(n.props.name ?? `Case ${n.props.ref}`)}</span>
                                <span className="block truncate text-xs text-muted-foreground">{String(n.props.place ?? "")}</span>
                              </span>
                              <span className="tabular shrink-0 text-xs text-muted-foreground">{formatDistance(n.distance)}</span>
                            </button>
                          </li>
                        ))}
                      </ul>
                    </section>
                  );
                })
              )}
              {userPos && <p className="px-2 pb-1 pt-1 text-xs text-subtle-foreground">Straight-line distances. Open a place for directions and travel time.</p>}
            </div>
          </div>
        )}

        {(selected || routeTo) && (
          <div className="absolute inset-x-3 bottom-8 z-10 sm:inset-x-auto sm:left-3 sm:w-[360px]">
            {routeTo ? (
              <Directions
                map={map}
                target={routeTo}
                origin={userPos}
                locating={locating}
                locationProblem={locationProblem}
                onRequestOrigin={requestPosition}
                onClose={() => setRouteTo(null)}
              />
            ) : (
              selected && (
                <FeatureDetails
                  selection={selected}
                  onClose={() => select(null)}
                  onSelect={setSelected}
                  onDirections={setRouteTo}
                  observationActions={
                    renderObservationActions
                      ? (id, refreshDetails) =>
                          renderObservationActions(id, () => {
                            refreshDetails();
                            setTileVersion((v) => v + 1);
                          })
                      : undefined
                  }
                  precise={precise}
                />
              )
            )}
          </div>
        )}
      </div>

      <D.Root open={panelOpen} onOpenChange={setPanelOpen}>
        <D.Portal>
          <D.Overlay className="fixed inset-0 z-50 bg-black/30 data-[state=open]:animate-fade-in lg:hidden" />
          <D.Content className="fixed inset-x-0 bottom-0 z-50 max-h-[80dvh] overflow-y-auto rounded-t-xl border-t border-border bg-surface p-4 pb-[calc(1rem+env(safe-area-inset-bottom))] shadow-lg data-[state=open]:animate-fade-up lg:hidden">
            <div className="mb-3 flex items-center justify-between">
              <D.Title className="text-base font-semibold">Layers and filters</D.Title>
              <D.Description className="sr-only">Choose which layers to show and filter wildlife records</D.Description>
              <D.Close className="rounded-md p-1.5 text-muted-foreground hover:bg-surface-muted" aria-label="Close"><X className="size-5" /></D.Close>
            </div>
            {panel}
          </D.Content>
        </D.Portal>
      </D.Root>
    </div>
  );
}

/** A filter toggle shown under a layer. */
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

function LegendIcon({ id }: { id: string }) {
  // Drawn on a canvas, so only in the browser; the server renders a placeholder.
  const src = useSyncExternalStore(noSubscription, () => iconDataUrl(id), () => "");
  // eslint-disable-next-line @next/next/no-img-element
  return src ? <img src={src} alt="" className="size-5" /> : <span className="size-5" />;
}
