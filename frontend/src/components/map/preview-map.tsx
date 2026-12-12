"use client";

import type { Map as MapLibre } from "maplibre-gl";
import { useRouter } from "next/navigation";
import { useCallback } from "react";
import { LAYER_COLORS } from "./icons";
import { MapCanvas } from "./map-canvas";

/**
 * Lightweight map of clustered wildlife records (optionally filtered), scroll-zoom off.
 * A click opens the full map (`href`) on the spot clicked, closer in on a dot or cluster.
 */
export function PreviewMap({ className, query, href = "/map" }: { className?: string; query?: string; href?: string }) {
  const router = useRouter();
  const onReady = useCallback(
    (map: MapLibre) => {
      map.scrollZoom.disable();
      map.addSource("pm-observations", {
        type: "vector",
        tiles: [`${window.location.origin}/api/tiles/observations/{z}/{x}/{y}${query ? `?${query}` : ""}`],
        minzoom: 3,
        maxzoom: 16,
      });
      map.addLayer({
        id: "pm-obs", type: "circle", source: "pm-observations", "source-layer": "observations",
        paint: {
          "circle-color": LAYER_COLORS.observations,
          "circle-opacity": 0.8,
          "circle-radius": ["step", ["get", "count"], 3.5, 2, 6, 10, 8, 100, 10.5, 1000, 13],
          "circle-stroke-width": 1.5,
          "circle-stroke-color": "#ffffff",
        },
      });
      map.getCanvas().style.cursor = "pointer";
      map.on("click", (e) => {
        const onDot = map.queryRenderedFeatures(e.point, { layers: ["pm-obs"] }).length > 0;
        const zoom = Math.min(map.getZoom() + (onDot ? 3 : 1.5), 15);
        const at = [e.lngLat.lng.toFixed(5), e.lngLat.lat.toFixed(5), zoom.toFixed(1)].join(",");
        router.push(`${href}${href.includes("?") ? "&" : "?"}at=${at}`);
      });
    },
    [query, href, router],
  );
  return (
    <MapCanvas
      className={className}
      onReady={onReady}
      geolocate={false}
      scale={false}
      embedded
      ariaLabel="Preview map of wildlife records. Click a spot to open it on the full map."
    />
  );
}
