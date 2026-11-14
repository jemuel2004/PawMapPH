"use client";

import { LngLatBounds, type GeoJSONSource, type Map as MapLibre } from "maplibre-gl";
import { useCallback, useEffect, useRef, useState } from "react";
import { MapCanvas } from "./map-canvas";

export type ResultPoint = { id: string; lat: number; lng: number; label: string; kind: "shelter" | "service" | "rescue" | "home"; href: string };

/** Map of the current result page; selecting a list item flies to its marker. */
export function ResultsMap({ points, activeId, className = "h-full" }: { points: ResultPoint[]; activeId?: string | null; className?: string }) {
  const mapRef = useRef<MapLibre | null>(null);
  const [ready, setReady] = useState(false);

  const fc = useCallback(
    (pts: ResultPoint[]) => ({
      type: "FeatureCollection" as const,
      features: pts.map((p) => ({ type: "Feature" as const, geometry: { type: "Point" as const, coordinates: [p.lng, p.lat] }, properties: { id: p.id, kind: p.kind, label: p.label, href: p.href } })),
    }),
    [],
  );

  const onReady = useCallback(
    (map: MapLibre) => {
      mapRef.current = map;
      map.addSource("pm-results", { type: "geojson", data: fc(points) });
      map.addLayer({
        id: "pm-results-points", type: "symbol", source: "pm-results",
        layout: { "icon-image": ["match", ["get", "kind"], "shelter", "pm-icon-shelter", "rescue", "pm-icon-rescue", "home", "pm-icon-home", "pm-icon-service"], "icon-allow-overlap": true },
      });
      map.addSource("pm-active", { type: "geojson", data: { type: "FeatureCollection", features: [] } });
      map.addLayer({
        id: "pm-active-ring", type: "circle", source: "pm-active",
        paint: { "circle-radius": 18, "circle-color": "rgba(0,0,0,0)", "circle-stroke-width": 3, "circle-stroke-color": "#1c1b19", "circle-stroke-opacity": 0.7 },
      });
      map.on("click", "pm-results-points", (e) => {
        const href = e.features?.[0]?.properties?.href;
        if (href) window.location.assign(String(href));
      });
      map.on("mouseenter", "pm-results-points", () => (map.getCanvas().style.cursor = "pointer"));
      map.on("mouseleave", "pm-results-points", () => (map.getCanvas().style.cursor = ""));
      setReady(true);
    },
    // eslint-disable-next-line react-hooks/exhaustive-deps
    [],
  );

  useEffect(() => {
    const map = mapRef.current;
    if (!ready || !map) return;
    (map.getSource("pm-results") as GeoJSONSource).setData(fc(points));
    if (points.length) {
      const b = new LngLatBounds();
      points.forEach((p) => b.extend([p.lng, p.lat]));
      map.fitBounds(b, { padding: 48, maxZoom: 14, duration: 600 });
    }
  }, [ready, points, fc]);

  useEffect(() => {
    const map = mapRef.current;
    if (!ready || !map) return;
    const p = points.find((x) => x.id === activeId);
    (map.getSource("pm-active") as GeoJSONSource).setData(
      p ? { type: "Feature", geometry: { type: "Point", coordinates: [p.lng, p.lat] }, properties: {} } : { type: "FeatureCollection", features: [] },
    );
    if (p) map.easeTo({ center: [p.lng, p.lat], zoom: Math.max(map.getZoom(), 13), duration: 500 });
  }, [ready, activeId, points]);

  return <MapCanvas className={className} onReady={onReady} geolocate={false} ariaLabel="Map of results" />;
}
