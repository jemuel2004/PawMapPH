"use client";

import { Popup, type GeoJSONSource, type Map as MapLibre, type Offset } from "maplibre-gl";
import { useRouter } from "next/navigation";
import { useCallback, useEffect, useRef, useState } from "react";
import { keepDrawn } from "./basemaps";
import { PIN_LAYOUT } from "./explore-layers";
import { MapCanvas } from "./map-canvas";
import { viewOf } from "./view-3d";

export type ResultPoint = { id: string; lat: number; lng: number; label: string; kind: "shelter" | "service" | "rescue" | "home"; href?: string };

const collection = (points: ResultPoint[]): GeoJSON.FeatureCollection => ({
  type: "FeatureCollection",
  features: points.map(({ lat, lng, ...properties }) => ({ type: "Feature", geometry: { type: "Point", coordinates: [lng, lat] }, properties })),
});

/** Where a place's name goes, around the pin that stands there. */
const BY_THE_PIN: Offset = {
  top: [0, 8], "top-left": [0, 8], "top-right": [0, 8],
  bottom: [0, -50], "bottom-left": [0, -50], "bottom-right": [0, -50],
  left: [20, -30], right: [-20, -30], center: [0, 0],
};

/**
 * Map of the current result page. The list item being pointed at is ringed on the map; choosing a
 * marker names the place, with a link to its page if it has one.
 */
export function ResultsMap({ points, activeId, className = "h-full", embedded = true }: {
  points: ResultPoint[];
  activeId?: string | null;
  className?: string;
  /** False where the map stays in place beside the list, so the wheel can zoom it. */
  embedded?: boolean;
}) {
  const router = useRouter();
  const [map, setMap] = useState<MapLibre | null>(null);
  const popup = useRef<Popup | null>(null);

  const onReady = useCallback((map: MapLibre) => {
    map.addSource("pm-results", { type: "geojson", data: collection([]) });
    map.addSource("pm-active", { type: "geojson", data: collection([]) });
    // On the ground, white around green, so the ring shows on light and dark maps.
    for (const [id, width, color] of [["pm-active-edge", 7, "#ffffff"], ["pm-active-ring", 3.5, "#1d5c4d"]] as const) {
      map.addLayer({ id, type: "circle", source: "pm-active", paint: { "circle-radius": 15, "circle-opacity": 0, "circle-stroke-width": width, "circle-stroke-color": color, "circle-pitch-alignment": "map" } });
    }
    map.addLayer({
      id: "pm-results-points", type: "symbol", source: "pm-results",
      layout: { ...PIN_LAYOUT, "icon-image": ["match", ["get", "kind"], "shelter", "pm-icon-shelter", "rescue", "pm-icon-rescue", "home", "pm-icon-home", "pm-icon-service"] },
    });
    map.on("click", "pm-results-points", (e) => {
      const feature = e.features?.[0];
      if (!feature) return;
      const { label, href } = feature.properties as ResultPoint;
      const name: HTMLElement = document.createElement(href ? "a" : "p");
      name.textContent = label;
      name.className = "block py-3 pl-4 pr-9 text-sm font-medium";
      if (href) {
        name.setAttribute("href", href);
        name.classList.add("text-primary", "hover:underline");
        name.addEventListener("click", (click) => {
          if (click.ctrlKey || click.metaKey || click.shiftKey) return; // Opens in a new tab or window.
          click.preventDefault();
          router.push(href);
        });
      }
      popup.current ??= new Popup({ offset: BY_THE_PIN, maxWidth: "260px" });
      popup.current
        .setLngLat((feature.geometry as GeoJSON.Point).coordinates as [number, number])
        .setDOMContent(name)
        .addTo(map);
    });
    map.on("mouseenter", "pm-results-points", () => (map.getCanvas().style.cursor = "pointer"));
    map.on("mouseleave", "pm-results-points", () => (map.getCanvas().style.cursor = ""));
    setMap(map);
    return () => {
      popup.current = null;
      setMap(null);
    };
  }, [router]);

  // The list is made anew on every render of the page; only real changes move the map.
  const key = JSON.stringify(points);
  useEffect(() => {
    if (!map) return;
    popup.current?.remove(); // It may name a place that is no longer shown.
    const shown = JSON.parse(key) as ResultPoint[];
    if (shown.length) {
      // Room above for the pins, and at the right for the controls.
      map.easeTo({ ...viewOf(map, shown.map((p) => [p.lng, p.lat]), { edges: { top: 76, right: 64, bottom: 32, left: 32 }, maxZoom: 14 }), duration: 700 });
    }
    return keepDrawn(map, () => (map.getSource("pm-results") as GeoJSONSource).setData(collection(shown)));
  }, [map, key]);

  useEffect(() => {
    if (!map) return;
    const p = (JSON.parse(key) as ResultPoint[]).find((x) => x.id === activeId);
    // The map stays still while someone runs down the list, unless the place is out of sight.
    if (p && !map.getBounds().contains([p.lng, p.lat])) map.easeTo({ center: [p.lng, p.lat], duration: 500 });
    return keepDrawn(map, () => (map.getSource("pm-active") as GeoJSONSource).setData(collection(p ? [p] : [])));
  }, [map, activeId, key]);

  return <MapCanvas className={className} onReady={onReady} geolocate={false} embedded={embedded} tilted ariaLabel="Map of results" />;
}
