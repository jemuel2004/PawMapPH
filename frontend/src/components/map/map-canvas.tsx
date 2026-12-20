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
  type StyleSpecification,
} from "maplibre-gl";
import { LoaderCircle, RotateCcw } from "lucide-react";
import { useEffect, useLayoutEffect, useRef, useState, type RefObject } from "react";
import { isDarkNow, useIsDark } from "@/components/layout/theme";
import { Button } from "@/components/ui/button";
import { locationError } from "@/hooks/use-my-location";
import { toast } from "@/utils/toast";
import { cn } from "@/utils";
import { keepOwnLayers, prepared, readSavedLook, saveLook, styleFor, styleKey, type Look } from "./basemaps";
import { addMarkerIcons } from "./icons";
import { controlSlot, MapControls, type Slots } from "./map-controls";
import { STREETS } from "./style-3d";
import { cameraLimits, CLOSEST, flyIn, goodFor3d, mayFlyIn, PHILIPPINES, scaleLand, settled, tiltAt, TURN, viewOf, type Edges, type View } from "./view-3d";

const STYLE_TIMEOUT_MS = 20_000;
const EVEN: Edges = { top: 16, right: 16, bottom: 16, left: 16 };

let workerConfigured = false;

/** Sharp enough: the finest screens would have the 3D map draw more than twice the pixels for a difference nobody sees. */
const sharpness = ({ depth }: Look) => (depth === "flat" ? window.devicePixelRatio : Math.min(window.devicePixelRatio, 2));
/** From where a map looks at its land. */
const angle = ({ depth }: Look, zoom: number) => (depth === "flat" ? { pitch: 0, bearing: 0 } : { pitch: tiltAt(zoom), bearing: TURN });

/** Why there is no map: the basemap couldn't be reached, or this browser can't draw maps at all. */
type Problem = "connection" | "browser";

export function MapCanvas({
  className,
  center,
  zoom = 12,
  onReady,
  geolocate = true,
  scale = true,
  embedded = false,
  ariaLabel = "Map",
  basemaps = false,
  rotate = false,
  tilted = false,
  edges,
  fullscreen,
  onLocate,
}: {
  className?: string;
  /** Where the map opens; without it, the whole country. */
  center?: [number, number];
  zoom?: number;
  /** Called once the map can be drawn on. `landed` resolves when the camera has arrived where the map opens. */
  onReady?: (map: MapLibre, landed: Promise<void>) => void | Promise<void> | (() => void);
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
  /** Show the map-type picker (map, satellite, hybrid, streets, terrain). */
  basemaps?: boolean;
  /** Allow turning and tilting, with the 3D view. The map opens in 3D where the device is up to it. */
  rotate?: boolean;
  /** For a small map: seen at an angle, with the land in relief and buildings, where the device is up to it. */
  tilted?: boolean;
  /** What covers the map at its sides, in pixels, so the whole country can be shown clear of it. */
  edges?: (map: MapLibre) => Edges;
  /** Element shown full screen by the full-screen button (adds the button). */
  fullscreen?: RefObject<HTMLElement | null>;
  /** The viewer's position each time the locate button finds it ([lng, lat], accuracy in metres). */
  onLocate?: (position: { lng: number; lat: number; accuracy: number }) => void;
}) {
  const container = useRef<HTMLDivElement>(null);
  const mapRef = useRef<MapLibre | null>(null);
  const latest = useRef({ onReady, onLocate, edges });
  const dark = useIsDark();
  // Keep the latest callbacks without re-creating the map when they change.
  useLayoutEffect(() => {
    latest.current = { onReady, onLocate, edges };
  });
  const [look, setLook] = useState<Look>(() => (basemaps ? readSavedLook(rotate) : { type: "default", depth: tilted && goodFor3d() ? "tilted" : "flat" }));
  const lookRef = useRef(look);
  const styleRef = useRef<string | null>(null);
  /** The style being shown: its address, or the style itself where it is ours. */
  const styleShown = useRef<StyleSpecification | string>("");
  const [problem, setProblem] = useState<Problem | null>(null);
  const [loaded, setLoaded] = useState(false);
  /** There is something to see. Until then the globe stays out of sight rather than appear in pieces. */
  const [drawn, setDrawn] = useState(false);
  const [controls, setControls] = useState<{ map: MapLibre; slots: Slots; whole: () => void } | null>(null);
  const [attempt, setAttempt] = useState(0);

  useEffect(() => {
    if (!container.current) return;
    if (!workerConfigured) {
      setWorkerUrl("/vendor/maplibre-gl-worker.mjs");
      workerConfigured = true;
    }
    const [opening, night] = [lookRef.current, isDarkNow()];
    styleRef.current = styleKey(opening, night);
    styleShown.current = styleFor(opening, night);
    const { limits, constrain } = cameraLimits();

    let map: MapLibre;
    try {
      map = new MapLibre({
        container: container.current,
        style: styleShown.current,
        transformStyle: prepared(opening, night),
        center: center ?? [122, 12],
        zoom: center ? zoom : 5,
        ...angle(opening, center ? zoom : 5),
        attributionControl: false,
        dragRotate: rotate,
        pitchWithRotate: rotate,
        touchPitch: rotate,
        maxPitch: 75,
        maxZoom: CLOSEST,
        transformConstrain: constrain,
        pixelRatio: sharpness(opening),
        // Smooth edges for buildings and columns, where the screen isn't fine enough to hide the steps.
        canvasContextAttributes: { antialias: (rotate || tilted) && window.devicePixelRatio < 1.5 },
        cooperativeGestures: embedded,
        locale: { "Map.Title": ariaLabel },
      });
    } catch {
      // MapLibre throws synchronously when the browser can't create a WebGL context.
      // eslint-disable-next-line react-hooks/set-state-in-effect -- reacting to that external failure
      setProblem("browser");
      return;
    }
    mapRef.current = map;
    if (!rotate) map.touchZoomRotate.disableRotation();
    /** Where the camera last stood to show the whole country. */
    let overview: View | null = null;
    const whole = () => (overview = viewOf(map, PHILIPPINES, { edges: latest.current.edges?.(map) ?? EVEN, ...angle(lookRef.current, 5) }));
    if (!center) map.jumpTo(whole());

    // Credits fold behind an (i) button: at once where they would cover much of the map, else after a while.
    map.addControl(new AttributionControl({ compact: embedded || rotate || undefined }), "bottom-right");
    const { clientWidth, clientHeight } = map.getContainer();
    const roomy = !embedded && clientWidth > 640 && clientHeight > 420;
    const foldCredits = () => {
      const credits = map.getContainer().querySelector(".maplibregl-ctrl-attrib.maplibregl-compact");
      if (!credits) return;
      credits.classList.remove("maplibregl-compact-show");
      credits.removeAttribute("open");
      map.off("sourcedata", foldCredits);
    };
    const folding = roomy ? window.setTimeout(foldCredits, 9000) : undefined;
    if (!roomy) {
      map.on("sourcedata", foldCredits);
      map.once("load", () => map.off("sourcedata", foldCredits));
    }

    // One column at the right, our own buttons among MapLibre's.
    const [view, depth, type] = [controlSlot(), controlSlot(), controlSlot()];
    map.addControl(new NavigationControl({ showCompass: false }), "top-right");
    if (rotate) {
      map.addControl(view, "top-right");
      map.addControl(depth, "top-right");
    }
    if (geolocate) {
      const control = new GeolocateControl({
        positionOptions: { enableHighAccuracy: true, timeout: 12_000, maximumAge: 30_000 },
        fitBoundsOptions: { maxZoom: 15 },
        trackUserLocation: true,
        showAccuracyCircle: true,
      });
      map.addControl(control, "top-right");
      control.on("geolocate", (e) =>
        latest.current.onLocate?.({ lng: e.coords.longitude, lat: e.coords.latitude, accuracy: e.coords.accuracy }),
      );
      control.on("error", locationError);
      control.on("outofmaxbounds", () => toast.info("You seem to be outside the area this map covers."));
    }
    if (fullscreen?.current) map.addControl(new FullscreenControl({ container: fullscreen.current }), "top-right");
    if (basemaps) {
      map.addControl(type, "top-right");
      setControls({ map, slots: { view: view.el, depth: depth.el, type: type.el }, whole: () => map.flyTo({ ...whole(), duration: 1600 }) });
    }
    if (scale) map.addControl(new ScaleControl({ unit: "metric" }), "bottom-left");
    addMarkerIcons(map);
    map.on("zoom", () => scaleLand(map));
    map.on("style.load", () => scaleLand(map));

    // Our own layers go on as soon as the style is there, without waiting for its tiles.
    let cleanup: (() => void) | undefined;
    const late = window.setTimeout(() => setProblem("connection"), STYLE_TIMEOUT_MS);
    map.once("style.load", () => {
      window.clearTimeout(late);
      setProblem(null);
      setLoaded(true);
      void settled(map, 2500).then(() => mapRef.current === map && setDrawn(true));
      const flies = !center && opening.depth === "globe" && mayFlyIn();
      const result = latest.current.onReady?.(map, flies ? flyIn(map, limits, whole()) : Promise.resolve());
      if (typeof result === "function") cleanup = result;
    });
    let [refused, reliefFailures] = [false, 0];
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
      // A missing tile leaves a gap; without the style, or the streets our own style is made of, there is no map.
      if (err?.url && (err.url === styleShown.current || err.url === STREETS)) {
        window.clearTimeout(late);
        setProblem("connection");
      }
      // Satellite or elevation tiles failing repeatedly: fall back to the standard map.
      const { type, depth } = lookRef.current;
      if ((type !== "default" || depth !== "flat") && /arcgisonline|elevation-tiles/.test(err?.url ?? "") && ++reliefFailures === 6) {
        toast.warning("That map type isn't available right now", { description: "Switched back to the standard map." });
        setLook({ type: "default", depth: "flat" });
      }
    });

    // While it shows the whole country, it still does when the map changes its size (a phone turned, say).
    const ro = new ResizeObserver(() => {
      const at = map.getCenter();
      const resting = overview && !map.isMoving() && Math.abs(map.getZoom() - overview.zoom) < 0.05 && Math.hypot(at.lng - overview.center.lng, at.lat - overview.center.lat) < 0.2;
      map.resize();
      if (resting) map.jumpTo(whole());
    });
    ro.observe(container.current);
    return () => {
      ro.disconnect();
      window.clearTimeout(late);
      window.clearTimeout(folding);
      cleanup?.();
      mapRef.current = null;
      map.remove();
      setControls(null);
    };
    // The map is created once (and again when someone retries); view props only apply initially.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [attempt]);

  // Swap the style with the theme or the chosen look, keeping our data layers.
  useEffect(() => {
    const map = mapRef.current;
    if (!map || !loaded) return;
    const key = styleKey(look, dark);
    if (styleRef.current === key) return;
    const before = lookRef.current.depth;
    styleRef.current = key;
    lookRef.current = look;
    styleShown.current = styleFor(look, dark);
    map.setPixelRatio(sharpness(look));
    map.setStyle(styleShown.current, { transformStyle: prepared(look, dark), diff: false });
    if (before === look.depth) return;
    const lean = () => map.easeTo({ ...angle(look, map.getZoom()), duration: look.depth === "flat" ? 800 : 1400 });
    if (look.depth === "flat") lean();
    else map.once("style.load", lean); // Into 3D once there is something to rise.
  }, [dark, loaded, look]);

  const retry = () => {
    setProblem(null);
    setLoaded(false);
    setDrawn(false);
    setAttempt((n) => n + 1);
  };
  const raised = look.depth === "globe";

  return (
    <div className={cn("relative overflow-hidden bg-surface-sunken", className)} data-sky={raised ? (dark ? "night" : "day") : undefined}>
      <div className={cn("h-full w-full transition-opacity duration-700", raised && !drawn && "opacity-0")}>
        {/* Sized with height, not inset: MapLibre's unlayered CSS sets position: relative on
            this element, which beats Tailwind's layered utilities. Its classes never change here,
            as React would then take away the ones MapLibre adds. */}
        <div ref={container} className="h-full w-full" />
      </div>
      {controls && loaded && !problem && (
        <MapControls
          {...controls}
          look={look}
          onLook={(next) => {
            setLook(next);
            saveLook(next, rotate);
          }}
          rotate={rotate}
          onWhole={controls.whole}
        />
      )}
      {!problem && (raised ? !drawn : !loaded) && (
        <div className="pointer-events-none absolute inset-0 flex items-center justify-center" role="status">
          <span className="flex animate-fade-in items-center gap-2 rounded-full bg-surface px-4 py-2 text-xs font-medium text-muted-foreground shadow-md">
            <LoaderCircle className="size-4 animate-spin text-primary" aria-hidden /> Loading map…
          </span>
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
