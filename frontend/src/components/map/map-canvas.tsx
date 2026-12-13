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
import { Box, RotateCcw } from "lucide-react";
import { useEffect, useLayoutEffect, useRef, useState, type RefObject } from "react";
import { useIsDark } from "@/components/layout/theme";
import { Button } from "@/components/ui/button";
import { locationError } from "@/hooks/use-my-location";
import { toast } from "@/utils/toast";
import { cn } from "@/utils";
import { BasemapSwitcher } from "./basemap-switcher";
import { addRelief, keepOwnLayers, readSavedBasemap, repairStyle, saveBasemap, styleFor, styleKey, STYLE_DARK, STYLE_LIGHT, tidyNames, type BasemapId } from "./basemaps";
import { addMarkerIcons } from "./icons";

export { STYLE_DARK, STYLE_LIGHT };
export const PH_VIEW: LngLatBoundsLike = [[116.6, 4.6], [127.0, 21.0]];
const STYLE_TIMEOUT_MS = 20_000;

let workerConfigured = false;

/** Every basemap passes through here on its way to the map. */
const adjusted = (prev: StyleSpecification | undefined, next: StyleSpecification) => keepOwnLayers(prev, tidyNames(repairStyle(next)));

/** Why there is no map: the basemap couldn't be reached, or this browser can't draw maps at all. */
type Problem = "connection" | "browser";

export function MapCanvas({
  className,
  bounds = PH_VIEW,
  center,
  zoom,
  onReady,
  geolocate = true,
  scale = true,
  embedded = false,
  ariaLabel = "Map",
  basemaps = false,
  rotate = false,
  fullscreen,
  onLocate,
}: {
  className?: string;
  bounds?: LngLatBoundsLike;
  center?: [number, number];
  zoom?: number;
  onReady?: (map: MapLibre) => void | Promise<void> | (() => void);
  geolocate?: boolean;
  /** Show the distance scale (small previews leave it out). */
  scale?: boolean;
  /**
   * For a map inside a page that scrolls: one finger and the mouse wheel scroll the page, two
   * fingers (or Ctrl and the wheel) move the map. MapLibre explains this when someone tries.
   */
  embedded?: boolean;
  /** Names the map for screen readers. */
  ariaLabel?: string;
  /** Show the map-type picker (street, satellite, hybrid, terrain and, with `rotate`, 3D). */
  basemaps?: boolean;
  /** Allow rotating and tilting, with a compass that resets north. */
  rotate?: boolean;
  /** Element shown full screen by the full-screen button (adds the button). */
  fullscreen?: RefObject<HTMLElement | null>;
  /** The viewer's position each time the locate button finds it ([lng, lat], accuracy in metres). */
  onLocate?: (position: { lng: number; lat: number; accuracy: number }) => void;
}) {
  const container = useRef<HTMLDivElement>(null);
  const mapRef = useRef<MapLibre | null>(null);
  const readyRef = useRef(onReady);
  const locateCb = useRef(onLocate);
  const dark = useIsDark();
  const darkRef = useRef(dark);
  // Keep the latest callbacks (and theme) without re-creating the map when they change.
  useLayoutEffect(() => {
    readyRef.current = onReady;
    locateCb.current = onLocate;
    darkRef.current = dark;
  });
  const [basemap, setBasemap] = useState<BasemapId>(() => {
    const saved = basemaps ? readSavedBasemap() : "default";
    return saved === "3d" && !rotate ? "default" : saved;
  });
  const basemapRef = useRef(basemap);
  /** The flat map type to go back to from 3D. */
  const flatRef = useRef<BasemapId>(basemap === "3d" ? "default" : basemap);
  const styleRef = useRef<string | null>(null);
  /** The style being shown: its address, or for imagery the style itself. */
  const styleShown = useRef<StyleSpecification | string>("");
  const [problem, setProblem] = useState<Problem | null>(null);
  const [loaded, setLoaded] = useState(false);
  const [attempt, setAttempt] = useState(0);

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
    styleShown.current = styleFor(basemapRef.current, initialDark);

    let map: MapLibre;
    try {
      map = new MapLibre({
        container: container.current,
        style: styleShown.current,
        transformStyle: adjusted,
        ...(center ? { center, zoom: zoom ?? 12 } : { bounds, fitBoundsOptions: { padding: 16 } }),
        attributionControl: false,
        dragRotate: rotate,
        pitchWithRotate: rotate,
        maxPitch: 70,
        cooperativeGestures: embedded,
        locale: { "Map.Title": ariaLabel },
        maxBounds: [[108, -4], [136, 28]],
        minZoom: 3.5,
      });
    } catch {
      // MapLibre throws synchronously when the browser can't create a WebGL context.
      // eslint-disable-next-line react-hooks/set-state-in-effect -- reacting to that external failure
      setProblem("browser");
      return;
    }
    mapRef.current = map;
    if (!rotate) map.touchZoomRotate.disableRotation();
    // Credits are written out where they fit, and folded behind an (i) button on small maps.
    map.addControl(new AttributionControl({ compact: embedded || undefined }), "bottom-right");
    // Unfolded they cover the map-type picker, so they start folded.
    const foldCredits = () => {
      const credits = map.getContainer().querySelector(".maplibregl-ctrl-attrib.maplibregl-compact");
      if (!credits) return;
      credits.classList.remove("maplibregl-compact-show");
      credits.removeAttribute("open");
      map.off("sourcedata", foldCredits);
    };
    map.on("sourcedata", foldCredits);
    map.once("load", () => map.off("sourcedata", foldCredits));
    map.addControl(new NavigationControl({ showCompass: rotate, visualizePitch: rotate }), "top-right");
    if (rotate) {
      // On phones the compass appears once there is something to turn back (globals.css).
      const markTurned = () => map.getContainer().toggleAttribute("data-turned", Math.abs(map.getBearing()) > 0.5 || map.getPitch() > 0.5);
      map.on("rotate", markTurned);
      map.on("pitch", markTurned);
    }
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
    }
    if (scale) map.addControl(new ScaleControl({ unit: "metric" }), "bottom-left");
    addMarkerIcons(map);

    // Relief and the 3D camera are added after each style finishes loading.
    let reliefFailures = 0;
    map.on("style.load", () => {
      const id = basemapRef.current;
      if (id === "terrain" || id === "3d") addRelief(map, id, darkRef.current);
      if (id === "3d" && map.getPitch() < 30) map.easeTo({ pitch: 60, bearing: map.getBearing() || -20, duration: 1400 });
    });

    // Our own layers go on as soon as the style is there, without waiting for its tiles.
    let cleanup: (() => void) | undefined;
    const late = window.setTimeout(() => setProblem("connection"), STYLE_TIMEOUT_MS);
    map.once("style.load", () => {
      window.clearTimeout(late);
      setProblem(null);
      setLoaded(true);
      const result = readyRef.current?.(map);
      if (typeof result === "function") cleanup = result;
    });
    let refused = false;
    map.on("error", (e) => {
      const err = e.error as { url?: string } | undefined;
      if (!err?.url) {
        // Without this, a mistake in our own drawing would go unnoticed.
        console.error(e.error);
        // The style itself was refused: its makers may have changed what we adjust, so use it as it comes.
        if (!refused && !map.getLayersOrder().length) {
          refused = true;
          map.setStyle(styleShown.current, { transformStyle: keepOwnLayers, diff: false });
        }
      }
      // A missing tile leaves a gap; without the style there is no map.
      if (err?.url && err.url === styleShown.current) {
        window.clearTimeout(late);
        setProblem("connection");
      }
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
      window.clearTimeout(late);
      cleanup?.();
      map.remove();
      mapRef.current = null;
    };
    // The map is created once (and again when someone retries); view props only apply initially.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [attempt]);

  // Swap the basemap with the theme or the chosen map type, keeping our data layers.
  useEffect(() => {
    const map = mapRef.current;
    if (!map || !loaded) return;
    const key = styleKey(basemap, dark);
    if (styleRef.current === key) return;
    const leaving3d = styleRef.current?.startsWith("3d:") && basemap !== "3d";
    styleRef.current = key;
    basemapRef.current = basemap;
    if (map.getTerrain()) map.setTerrain(null);
    styleShown.current = styleFor(basemap, dark);
    map.setStyle(styleShown.current, { transformStyle: adjusted, diff: false });
    if (leaving3d) map.easeTo({ pitch: 0, bearing: rotate ? map.getBearing() : 0, duration: 800 });
  }, [dark, loaded, basemap, rotate]);

  const retry = () => {
    setProblem(null);
    setLoaded(false);
    setAttempt((n) => n + 1);
  };
  const chooseBasemap = (id: BasemapId) => {
    if (id !== "3d") flatRef.current = id;
    setBasemap(id);
    saveBasemap(id);
  };
  const toggle3d = () => chooseBasemap(basemap === "3d" ? flatRef.current : "3d");

  return (
    <div className={cn("relative overflow-hidden bg-surface-sunken", className)}>
      {/* Sized with height, not inset: MapLibre's unlayered CSS sets position: relative on
          this element, which beats Tailwind's layered utilities. */}
      <div ref={container} className="h-full w-full" />
      {basemaps && loaded && !problem && (
        <BasemapSwitcher value={basemap} onChange={chooseBasemap} allow3d={rotate} className="absolute bottom-9 right-2.5 z-10" />
      )}
      {/* One tap to tilt the map into 3D (terrain and buildings) and back, above the map-type picker. */}
      {basemaps && rotate && loaded && !problem && (
        <button
          type="button"
          onClick={toggle3d}
          aria-pressed={basemap === "3d"}
          aria-label="3D view"
          title={basemap === "3d" ? "Back to the flat map" : "Tilt the map in 3D, with terrain and buildings"}
          className={cn(
            "absolute bottom-[5.5rem] right-2.5 z-10 flex h-11 items-center gap-1 rounded-xl border px-2.5 text-xs font-bold shadow-md transition-[background-color,box-shadow,transform] duration-150 hover:shadow-lg active:scale-[0.97] sm:h-10",
            basemap === "3d" ? "border-primary bg-primary text-primary-foreground" : "border-border bg-surface text-foreground",
          )}
        >
          <Box className="size-4" aria-hidden /> 3D
        </button>
      )}
      {!loaded && !problem && (
        <div className="pointer-events-none absolute inset-0 flex items-center justify-center" role="status">
          <span className="animate-shimmer rounded-md bg-surface px-3 py-1.5 text-xs text-muted-foreground shadow-sm">Loading map…</span>
        </div>
      )}
      {problem && (
        <div className="absolute inset-0 flex flex-col items-center justify-center gap-3 bg-surface-sunken p-6 text-center" role="alert">
          <p className="max-w-xs text-sm text-muted-foreground">
            {problem === "browser"
              ? "This browser can't draw the map. Try another browser, or turn on hardware acceleration in its settings."
              : "The map couldn't load. Check your internet connection, then try again."}
          </p>
          {problem === "connection" && <Button size="sm" variant="secondary" onClick={retry}><RotateCcw /> Try again</Button>}
        </div>
      )}
    </div>
  );
}
