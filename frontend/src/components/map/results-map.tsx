"use client";

import { LngLatBounds, Popup, type GeoJSONSource, type Map as MapLibre } from "maplibre-gl";
import { useRouter } from "next/navigation";
import { useCallback, useEffect, useRef, useState } from "react";
import { keepDrawn } from "./basemaps";
import { MapCanvas } from "./map-canvas";

export type ResultPoint = { id: string; lat: number; lng: number; label: string; kind: "shelter" | "service" | "rescue" | "home"; href?: string };

const collection = (points: ResultPoint[]): GeoJSON.FeatureCollection => ({
  type: "FeatureCollection",
  features: points.map(({ lat, lng, ...properties }) => ({ type: "Feature", geometry: { type: "Point", coordinates: [lng, lat] }, properties })),
});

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
    map.addLayer({
      id: "pm-results-points", type: "symbol", source: "pm-results",
      layout: { "icon-image": ["match", ["get", "kind"], "shelter", "pm-icon-shelter", "rescue", "pm-icon-rescue", "home", "pm-icon-home", "pm-icon-service"], "icon-allow-overlap": true },
    });
    // White around green, so the ring shows on light and dark maps.
    for (const [id, width, color] of [["pm-active-edge", 6, "#ffffff"], ["pm-active-ring", 3, "#1d5c4d"]] as const) {
      map.addLayer({ id, type: "circle", source: "pm-active", paint: { "circle-radius": 18, "circle-opacity": 0, "circle-stroke-width": width, "circle-stroke-color": color } });
    }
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
      popup.current ??= new Popup({ offset: 18, maxWidth: "260px" });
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
      const bounds = new LngLatBounds();
      for (const p of shown) bounds.extend([p.lng, p.lat]);
      map.fitBounds(bounds, { padding: 48, maxZoom: 14, duration: 600 });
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

  return <MapCanvas className={className} onReady={onReady} geolocate={false} embedded={embedded} ariaLabel="Map of results" />;
}
