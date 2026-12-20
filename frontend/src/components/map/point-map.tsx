"use client";

import { Marker, type Map as MapLibre } from "maplibre-gl";
import { useCallback } from "react";
import { pinElement } from "./icons";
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
  color,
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
        map.addLayer({ id: "pm-area-fill", type: "fill", source: "pm-area", paint: { "fill-color": color ?? "#b8492a", "fill-opacity": 0.16 } });
        map.addLayer({ id: "pm-area-line", type: "line", source: "pm-area", paint: { "line-color": color ?? "#b8492a", "line-width": 2, "line-opacity": 0.8 } });
      } else {
        new Marker({ element: pinElement(color), anchor: "bottom" }).setLngLat([lng, lat]).addTo(map);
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
      embedded
      tilted
      onReady={onReady}
      ariaLabel={approximateMeters ? "Approximate location" : "Location"}
    />
  );
}
