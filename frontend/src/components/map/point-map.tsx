"use client";

import { Marker, type Map as MapLibre } from "maplibre-gl";
import { useCallback } from "react";
import { MapCanvas } from "./map-canvas";

/** A circle of `meters` around a point, as polygon coordinates. */
export function circle(lng: number, lat: number, meters: number, steps = 64) {
  const coords: [number, number][] = [];
  const dLat = meters / 111_320;
  const dLng = meters / (111_320 * Math.cos((lat * Math.PI) / 180));
  for (let i = 0; i <= steps; i++) {
    const t = (i / steps) * Math.PI * 2;
    coords.push([lng + dLng * Math.cos(t), lat + dLat * Math.sin(t)]);
  }
  return coords;
}

/** A small map centred on one place: an exact pin, or a shaded circle when the location is approximate. */
export function PointMap({
  lat,
  lng,
  approximateMeters,
  zoom = 15,
  className = "h-56",
  color = "#b8492a",
}: {
  lat: number;
  lng: number;
  approximateMeters?: number;
  zoom?: number;
  className?: string;
  color?: string;
}) {
  const onReady = useCallback(
    (map: MapLibre) => {
      if (approximateMeters) {
        map.addSource("pm-area", {
          type: "geojson",
          data: { type: "Feature", properties: {}, geometry: { type: "Polygon", coordinates: [circle(lng, lat, approximateMeters)] } },
        });
        map.addLayer({ id: "pm-area-fill", type: "fill", source: "pm-area", paint: { "fill-color": color, "fill-opacity": 0.12 } });
        map.addLayer({ id: "pm-area-line", type: "line", source: "pm-area", paint: { "line-color": color, "line-width": 2, "line-opacity": 0.7 } });
      } else {
        const el = document.createElement("div");
        el.innerHTML = `<svg width="30" height="40" viewBox="0 0 34 44" aria-hidden="true"><path d="M17 1C8.2 1 1 8 1 16.7 1 28.6 15.4 42 16 42.6a1.4 1.4 0 0 0 2 0C18.6 42 33 28.6 33 16.7 33 8 25.8 1 17 1Z" fill="${color}" stroke="#fff" stroke-width="2"/><circle cx="17" cy="16.5" r="5.5" fill="#fff"/></svg>`;
        new Marker({ element: el, anchor: "bottom" }).setLngLat([lng, lat]).addTo(map);
      }
    },
    [lat, lng, approximateMeters, color],
  );

  return (
    <MapCanvas
      className={className}
      center={[lng, lat]}
      zoom={approximateMeters ? Math.min(zoom, 14) : zoom}
      geolocate={false}
      onReady={onReady}
      ariaLabel={approximateMeters ? "Approximate location" : "Location"}
    />
  );
}
