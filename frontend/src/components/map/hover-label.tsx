"use client";

import type { Map as MapLibre, MapMouseEvent } from "maplibre-gl";
import { useEffect, useState } from "react";
import { formatNumber } from "@pawmap/shared/format";
import { cn } from "@/utils";
import { pointAtColumn } from "./columns";
import { markersAt, type Marker } from "./explore-layers";
import { placeSummary, placeTitle } from "./feature-details";
import { LAYER_COLORS } from "./icons";
import { LAYER_LABELS, PLACE_LAYERS } from "./layers";

type Pointed = { marker: Marker; x: number; y: number; left: boolean; up: boolean };

/** With a mouse: what is under it, before it is clicked. A group tells what it is made of. The chosen place has its card. */
export function HoverLabel({ map, chosen }: { map: MapLibre | null; chosen?: [number, number] }) {
  const [pointed, setPointed] = useState<Pointed | null>(null);

  useEffect(() => {
    if (!map || !window.matchMedia("(hover: hover) and (pointer: fine)").matches) return;
    let frame = 0;
    const leave = () => {
      cancelAnimationFrame(frame);
      frame = 0;
      setPointed(null);
      pointAtColumn(map, null);
      map.getCanvas().style.cursor = "";
    };
    const look = ({ point: { x, y } }: MapMouseEvent) => {
      if (frame) return;
      frame = requestAnimationFrame(() => {
        frame = 0;
        if (map.isMoving() || !map.getLayersOrder().length) return;
        const [marker] = markersAt(map, { x, y }, 0);
        if (!marker) return leave();
        const { clientWidth, clientHeight } = map.getContainer();
        map.getCanvas().style.cursor = "pointer";
        pointAtColumn(map, marker.kind === "records" ? (marker.column ?? null) : null);
        setPointed({ marker, x, y, left: x > clientWidth - 240, up: y > clientHeight - 170 });
      });
    };
    map.on("mousemove", look);
    map.on("mouseout", leave);
    map.on("movestart", leave);
    return () => {
      map.off("mousemove", look);
      map.off("mouseout", leave);
      map.off("movestart", leave);
      cancelAnimationFrame(frame);
    };
  }, [map]);

  if (!pointed || pointed.marker.coords.join() === chosen?.join()) return null;
  const { marker, x, y, left, up } = pointed;
  return (
    <div
      aria-hidden
      className={cn("pointer-events-none absolute z-10 w-max max-w-56 rounded-xl border border-border bg-surface px-3 py-2 text-xs shadow-lg", left && "-translate-x-full", up && "-translate-y-full")}
      style={{ left: x + (left ? -14 : 14), top: y + (up ? -10 : 14) }}
    >
      {marker.kind === "place" ? (
        <>
          <p className="font-semibold">{placeTitle(marker.layer, marker.props)}</p>
          <p className="text-muted-foreground">{placeSummary(marker.layer, marker.props)}</p>
        </>
      ) : marker.kind === "places" ? (
        <>
          <p className="mb-1 font-semibold">{formatNumber(marker.total)} places</p>
          <ul className="space-y-0.5 text-muted-foreground">
            {PLACE_LAYERS.filter((layer) => marker.counts[layer]).map((layer) => (
              <li key={layer} className="flex items-center gap-1.5">
                <span className="size-2 rounded-full" style={{ background: LAYER_COLORS[layer] }} />
                <span className="flex-1">{LAYER_LABELS[layer]}</span>
                <span className="tabular pl-3 text-foreground">{formatNumber(marker.counts[layer])}</span>
              </li>
            ))}
          </ul>
        </>
      ) : (
        <p className="font-semibold">{marker.kind === "records" ? `${formatNumber(marker.count)} wildlife records` : "Wildlife record"}</p>
      )}
    </div>
  );
}
