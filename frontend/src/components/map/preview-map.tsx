"use client";

import type { Map as MapLibre } from "maplibre-gl";
import { useRouter } from "next/navigation";
import { useCallback, useEffect, useState } from "react";
import { useIsDark } from "@/components/layout/theme";
import { keepDrawn } from "./basemaps";
import { addColumns, columnAt, inkNumbers } from "./columns";
import { LAYER_COLORS } from "./icons";
import { MapCanvas } from "./map-canvas";
import { goodFor3d } from "./view-3d";

/** The columns rise above the places they stand on. */
const ROOM = { top: 72, right: 28, bottom: 24, left: 28 };

/**
 * Lightweight map of wildlife records (optionally filtered), scroll-zoom off: seen at an angle with
 * groups as columns, or on a modest device from above with groups as circles.
 * A click opens the full map (`href`) on the spot clicked, closer in on a dot or group.
 */
export function PreviewMap({ className, query, href = "/map" }: { className?: string; query?: string; href?: string }) {
  const router = useRouter();
  const dark = useIsDark();
  /** The map, once it has columns. */
  const [raised, setRaised] = useState<MapLibre | null>(null);
  useEffect(() => {
    if (raised) return keepDrawn(raised, () => inkNumbers(raised, dark));
  }, [raised, dark]);

  const onReady = useCallback(
    (map: MapLibre) => {
      map.scrollZoom.disable();
      const columns = goodFor3d();
      map.addSource("pm-observations", {
        type: "vector",
        tiles: [`${window.location.origin}/api/tiles/observations/{z}/{x}/{y}${query ? `?${query}` : ""}`],
        minzoom: 3,
        maxzoom: 16,
      });
      map.addLayer({
        id: "pm-obs", type: "circle", source: "pm-observations", "source-layer": "observations",
        ...(columns && { filter: ["==", ["get", "count"], 1] }),
        paint: {
          "circle-color": LAYER_COLORS.observations,
          "circle-opacity": 0.8,
          "circle-radius": ["step", ["get", "count"], 3.5, 2, 6, 10, 8, 100, 10.5, 1000, 13],
          "circle-stroke-width": 1.5,
          "circle-stroke-color": "#ffffff",
        },
      });
      if (columns) {
        addColumns(map);
        setRaised(map);
      }
      map.getCanvas().style.cursor = "pointer";
      map.on("click", (e) => {
        const onDot = map.queryRenderedFeatures(e.point, { layers: ["pm-obs"] }).length > 0 || (columns && columnAt(map, e.point, 4) !== null);
        const zoom = Math.min(map.getZoom() + (onDot ? 3 : 1.5), 15);
        const at = [e.lngLat.lng.toFixed(5), e.lngLat.lat.toFixed(5), zoom.toFixed(1)].join(",");
        router.push(`${href}${href.includes("?") ? "&" : "?"}at=${at}`);
      });
      return () => setRaised(null);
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
      tilted
      edges={() => ROOM}
      ariaLabel="Preview map of wildlife records. Click a spot to open it on the full map."
    />
  );
}
