"use client";

import "maplibre-gl/dist/maplibre-gl.css";
import {
  AttributionControl,
  FullscreenControl,
  GeolocateControl,
  Map as MapLibre,
  NavigationControl,
  ScaleControl,
  setWorkerUrl,
  type LngLatBoundsLike,
  type StyleSpecification,
} from "maplibre-gl";
import { useEffect, useLayoutEffect, useRef, useState, type RefObject } from "react";
import { useIsDark } from "@/components/layout/theme";
import { toast } from "@/utils/toast";
import { cn } from "@/utils";
import { BasemapSwitcher } from "./basemap-switcher";
import { addRelief, nullSafeFilters, readSavedBasemap, saveBasemap, styleFor, styleKey, STYLE_DARK, STYLE_LIGHT, type BasemapId } from "./basemaps";
import { addMarkerIcons } from "./icons";

export { STYLE_DARK, STYLE_LIGHT };
export const PH_VIEW: LngLatBoundsLike = [[116.6, 4.6], [127.0, 21.0]];

let workerConfigured = false;

/** Our own sources and layers use this prefix so they survive basemap swaps. */
export const OWN = "pm-";

function keepOwnLayers(prev: StyleSpecification | undefined, next: StyleSpecification): StyleSpecification {
  if (!prev) return next;
  const sources = { ...next.sources };
  for (const [id, src] of Object.entries(prev.sources)) if (id.startsWith(OWN)) sources[id] = src;
  return { ...next, sources, layers: [...next.layers, ...prev.layers.filter((l) => l.id.startsWith(OWN))] };
}

/** Every basemap passes through here: its filters made null-safe (basemaps.ts), our own layers kept. */
function transformStyle(prev: StyleSpecification | undefined, next: StyleSpecification): StyleSpecification {
  return keepOwnLayers(prev, nullSafeFilters(next));
}

/** Explains why the browser didn't share a location (Geolocation API error codes). */
export function locationError(err: { code: number }) {
  if (!window.isSecureContext) {
    toast.warning("Location needs a secure connection", { description: "Open PawMap over https (or on this computer at localhost) to use your location." });
  } else if (err.code === 1) {
    toast.warning("Location access is blocked", { description: "Allow location for this site in your browser settings, then try again." });
  } else if (err.code === 3) {
    toast.warning("Finding your location took too long", { description: "Move to an open area or check that location services are on." });
  } else {
    toast.warning("Your location isn't available right now", { description: "Check that location services are on, or search for a place instead." });
  }
}

/** Lets a parent start the locate button's search (e.g. "Near me"). */
export type LocateHandle = { locate: () => void };

export function MapCanvas({
  className,
  bounds = PH_VIEW,
  center,
  zoom,
  onReady,
  geolocate = true,
  scale = true,
  interactive = true,
  ariaLabel = "Map",
  basemaps = false,
  rotate = false,
  fullscreen,
  onLocate,
  locateRef,
}: {
  className?: string;
  bounds?: LngLatBoundsLike;
  center?: [number, number];
  zoom?: number;
  onReady?: (map: MapLibre) => void | Promise<void> | (() => void);
  geolocate?: boolean;
  /** Show the distance scale (small previews leave it out). */
  scale?: boolean;
  interactive?: boolean;
  ariaLabel?: string;
  /** Show the map-type picker (street, satellite, hybrid, terrain and, with `rotate`, 3D). */
  basemaps?: boolean;
  /** Allow rotating and tilting, with a compass that resets north. */
  rotate?: boolean;
  /** Element shown full screen by the full-screen button (adds the button). */
  fullscreen?: RefObject<HTMLElement | null>;
  /** The viewer's position each time the locate button finds it ([lng, lat], accuracy in metres). */
  onLocate?: (position: { lng: number; lat: number; accuracy: number }) => void;
  locateRef?: RefObject<LocateHandle | null>;
}) {
  const container = useRef<HTMLDivElement>(null);
  const mapRef = useRef<MapLibre | null>(null);
  const readyRef = useRef(onReady);
  const locateCb = useRef(onLocate);
  // Keep the latest callbacks without re-creating the map when they change.
  useLayoutEffect(() => {
    readyRef.current = onReady;
    locateCb.current = onLocate;
  });
  const dark = useIsDark();
  const [basemap, setBasemap] = useState<BasemapId>(() => {
    const saved = basemaps ? readSavedBasemap() : "default";
    return saved === "3d" && !rotate ? "default" : saved;
  });
  const basemapRef = useRef(basemap);
  const styleRef = useRef<string | null>(null);
  const [failed, setFailed] = useState(false);
  const [loaded, setLoaded] = useState(false);

  useEffect(() => {
    if (!container.current) return;
    if (!workerConfigured) {
      setWorkerUrl("/vendor/maplibre-gl-worker.mjs");
      workerConfigured = true;
    }
    const initialDark = document.documentElement.getAttribute("data-theme")
      ? document.documentElement.getAttribute("data-theme") === "dark"
      : window.matchMedia("(prefers-color-scheme: dark)").matches;
    styleRef.current = styleKey(basemapRef.current, initialDark);

    let map: MapLibre;
    try {
      map = new MapLibre({
        container: container.current,
        style: styleFor(basemapRef.current, initialDark),
        transformStyle,
        ...(center ? { center, zoom: zoom ?? 12 } : { bounds, fitBoundsOptions: { padding: 16 } }),
        attributionControl: false,
        interactive,
        dragRotate: rotate,
        pitchWithRotate: rotate,
        maxPitch: 70,
        cooperativeGestures: false,
        maxBounds: [[108, -4], [136, 28]],
        minZoom: 3.5,
      });
    } catch {
      // MapLibre throws synchronously when the browser can't create a WebGL context.
      // eslint-disable-next-line react-hooks/set-state-in-effect -- reacting to that external failure
      setFailed(true);
      return;
    }
    mapRef.current = map;
    if (!rotate) map.touchZoomRotate.disableRotation();
    map.addControl(new AttributionControl({ compact: true }), "bottom-right");
    if (interactive) {
      map.addControl(new NavigationControl({ showCompass: rotate, visualizePitch: rotate }), "top-right");
      if (fullscreen?.current) map.addControl(new FullscreenControl({ container: fullscreen.current }), "top-right");
      if (geolocate) {
        const control = new GeolocateControl({
          positionOptions: { enableHighAccuracy: true, timeout: 12_000, maximumAge: 30_000 },
          fitBoundsOptions: { maxZoom: 15 },
          trackUserLocation: true,
          showAccuracyCircle: true,
        });
        map.addControl(control, "top-right");
        control.on("geolocate", (e) =>
          locateCb.current?.({ lng: e.coords.longitude, lat: e.coords.latitude, accuracy: e.coords.accuracy }),
        );
        control.on("error", locationError);
        control.on("outofmaxbounds", () => toast.info("You seem to be outside the area this map covers."));
        if (locateRef) locateRef.current = { locate: () => void control.trigger() };
      }
      if (scale) map.addControl(new ScaleControl({ unit: "metric" }), "bottom-left");
    }
    addMarkerIcons(map);

    // Relief and the 3D camera are added after each style finishes loading.
    let reliefFailures = 0;
    map.on("style.load", () => {
      const id = basemapRef.current;
      if (id === "terrain" || id === "3d") addRelief(map, id);
      if (id === "3d" && map.getPitch() < 30) map.easeTo({ pitch: 60, bearing: map.getBearing() || -20, duration: 1400 });
    });

    let cleanup: (() => void) | undefined;
    map.once("load", () => {
      // Start the credits collapsed to their (i) button on small screens, so they
      // don't cover the map-type picker; a tap opens them.
      const attrib = container.current?.querySelector(".maplibregl-ctrl-attrib");
      attrib?.classList.remove("maplibregl-compact-show");
      attrib?.removeAttribute("open");
      setLoaded(true);
      const result = readyRef.current?.(map);
      if (typeof result === "function") cleanup = result;
    });
    map.on("error", (e) => {
      const err = e.error as { status?: number; url?: string } | undefined;
      // A failed basemap request should not blank the whole page.
      if (!map.loaded() && err?.status && basemapRef.current === "default") setFailed(true);
      // Satellite or terrain tiles failing repeatedly: fall back to the standard map.
      if (basemapRef.current !== "default" && /arcgisonline|elevation-tiles/.test(err?.url ?? "") && ++reliefFailures === 6) {
        toast.warning("That map type isn't available right now", { description: "Switched back to the standard map." });
        setBasemap("default");
      }
    });

    const ro = new ResizeObserver(() => map.resize());
    ro.observe(container.current);
    return () => {
      ro.disconnect();
      cleanup?.();
      map.remove();
      mapRef.current = null;
      if (locateRef) locateRef.current = null;
    };
    // The map is created once; view props only apply initially.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  // Swap the basemap with the theme or the chosen map type, keeping our data layers.
  useEffect(() => {
    const map = mapRef.current;
    if (!map || !loaded) return;
    const key = styleKey(basemap, dark);
    if (styleRef.current === key) return;
    const leaving3d = styleRef.current === "3d";
    styleRef.current = key;
    basemapRef.current = basemap;
    if (map.getTerrain()) map.setTerrain(null);
    map.setStyle(styleFor(basemap, dark), { transformStyle, diff: false });
    if (leaving3d) map.easeTo({ pitch: 0, bearing: rotate ? map.getBearing() : 0, duration: 800 });
  }, [dark, loaded, basemap, rotate]);

  const chooseBasemap = (id: BasemapId) => {
    setBasemap(id);
    saveBasemap(id);
  };

  return (
    <div className={cn("relative overflow-hidden bg-surface-sunken", className)}>
      {/* Sized with height, not inset: MapLibre's unlayered CSS sets position: relative on
          this element, which beats Tailwind's layered utilities. */}
      <div ref={container} className="h-full w-full" role="region" aria-label={ariaLabel} />
      {basemaps && loaded && !failed && (
        <BasemapSwitcher value={basemap} onChange={chooseBasemap} allow3d={rotate} className="absolute bottom-9 right-2.5 z-10" />
      )}
      {!loaded && !failed && (
        <div className="pointer-events-none absolute inset-0 flex items-center justify-center">
          <span className="animate-shimmer rounded-md bg-surface px-3 py-1.5 text-xs text-muted-foreground shadow-sm">Loading map…</span>
        </div>
      )}
      {failed && (
        <div className="absolute inset-0 flex items-center justify-center p-6 text-center">
          <p className="max-w-xs text-sm text-muted-foreground">
            The map couldn&apos;t load. Check your internet connection, then refresh the page.
          </p>
        </div>
      )}
    </div>
  );
}
