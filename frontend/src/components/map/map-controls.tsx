"use client";

import type { IControl, Map as MapLibre } from "maplibre-gl";
import { Earth, Rotate3d } from "lucide-react";
import { useEffect, useRef, useState, type ComponentProps, type ReactNode } from "react";
import { createPortal } from "react-dom";
import { cn } from "@/utils";
import { BasemapSwitcher } from "./basemap-switcher";
import type { Look } from "./basemaps";
import { flyAround, tiltAt } from "./view-3d";

/** Places for our own buttons in MapLibre's column of controls (globals.css), so that all of them line up. */
export type Slots = { view: HTMLElement; depth: HTMLElement; type: HTMLElement };
export function controlSlot(): IControl & { el: HTMLElement } {
  const el = document.createElement("div");
  el.className = "maplibregl-ctrl maplibregl-ctrl-group";
  return { el, onAdd: () => el, onRemove: () => el.remove() };
}

function ControlButton({ label, className, ...props }: ComponentProps<"button"> & { label: string }) {
  return (
    <button
      type="button"
      aria-label={label}
      title={label}
      className={cn("text-foreground aria-pressed:bg-primary! aria-pressed:text-primary-foreground [&_svg]:size-5", className)}
      {...props}
    />
  );
}

/** A needle that follows the map's turns and tilt. It is moved directly, as React has no part in every frame of a flight. */
function Compass({ map }: { map: MapLibre }) {
  const needle = useRef<SVGSVGElement>(null);
  useEffect(() => {
    const turn = () => {
      needle.current!.style.transform = `perspective(80px) rotateX(${Math.min(map.getPitch(), 45)}deg) rotate(${-map.getBearing()}deg)`;
    };
    turn();
    map.on("rotate", turn);
    map.on("pitch", turn);
    return () => {
      map.off("rotate", turn);
      map.off("pitch", turn);
    };
  }, [map]);
  return (
    <svg ref={needle} viewBox="0 0 24 24" className="size-7!" aria-hidden>
      <path d="M12 1 16.5 12h-9Z" fill="#e0452f" />
      <path d="M12 23 7.5 12h9Z" fill="currentColor" opacity=".4" />
      <circle cx="12" cy="12" r="1.6" fill="var(--surface)" />
    </svg>
  );
}

/** The main map's own buttons: the view (north up, the whole country), its depth (3D, a flight around), and the map type. */
export function MapControls({ map, slots, look, onLook, rotate, onWhole }: {
  map: MapLibre;
  slots: Slots;
  look: Look;
  onLook: (look: Look) => void;
  /** The map can be turned and tilted, and so be seen in 3D. */
  rotate: boolean;
  /** Goes back to the view of the whole country. */
  onWhole: () => void;
}) {
  const raised = look.depth === "globe";
  const [flight, setFlight] = useState<{ stop: () => void } | null>(null);
  const circle = () => (flight ? flight.stop() : setFlight({ stop: flyAround(map, () => setFlight(null)) }));
  const into = (slot: HTMLElement, children: ReactNode) => createPortal(children, slot);

  return (
    <>
      {rotate && into(slots.view, (
        <>
          <ControlButton
            label="Turn north up"
            onClick={() => map.easeTo({ bearing: 0, pitch: raised ? tiltAt(map.getZoom()) : 0, duration: 700 })}
          >
            <Compass map={map} />
          </ControlButton>
          <ControlButton label="See the whole country" onClick={onWhole}><Earth aria-hidden /></ControlButton>
        </>
      ))}
      {rotate && into(slots.depth, (
        <>
          <ControlButton
            label="3D view"
            title={raised ? "Back to the flat map" : "See the map in 3D"}
            aria-pressed={raised}
            className="text-[0.8125rem] font-extrabold tracking-tight"
            onClick={() => {
              flight?.stop();
              onLook({ ...look, depth: raised ? "flat" : "globe" });
            }}
          >
            3D
          </ControlButton>
          {raised && <ControlButton label="Fly around" aria-pressed={Boolean(flight)} data-fly-around onClick={circle}><Rotate3d aria-hidden /></ControlButton>}
        </>
      ))}
      {into(slots.type, <BasemapSwitcher value={look.type} onChange={(type) => onLook({ ...look, type })} />)}
    </>
  );
}
