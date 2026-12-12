"use client";

import { LocateFixed, Map as MapIcon } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Skeleton } from "@/components/ui/layout-bits";
import { useFetched } from "@/hooks/use-fetched";
import { formatDistance } from "@pawmap/shared/format";
import { placeTitle } from "./feature-details";
import { MapPanel } from "./map-panel";

export type Near = { lng: number; lat: number; distance: number; props: Record<string, unknown> };
type NearKind = "services" | "shelters" | "rescues";

const GROUPS: { kind: NearKind; title: string }[] = [
  { kind: "services", title: "Veterinary services" },
  { kind: "shelters", title: "Shelters and rescue groups" },
  { kind: "rescues", title: "Open rescue cases" },
];

/** The closest places to the viewer or, when they don't share their location, to the middle of the map. */
export function NearPanel({
  from,
  ofMap,
  problem,
  onLocate,
  onUseMap,
  onPick,
  onClose,
}: {
  /** The point distances are measured from; null while the viewer's position isn't known. */
  from: [lng: number, lat: number] | null;
  ofMap: boolean;
  problem: string | null;
  onLocate: () => void;
  onUseMap: () => void;
  onPick: (kind: NearKind, place: Near) => void;
  onClose: () => void;
}) {
  const places = useFetched<Record<NearKind, Near[]>>(from && `/api/map/nearest?lat=${from[1]}&lng=${from[0]}&limit=4`);
  return (
    <MapPanel
      label="Places nearby"
      title={ofMap ? "Near the middle of the map" : "Near you"}
      subtitle="Straight-line distances"
      onClose={onClose}
    >
      {!from ? (
        problem ? (
          <div className="space-y-3 text-sm" role="alert">
            <p className="text-muted-foreground">{problem}</p>
            <p className="text-muted-foreground">You can also see what is close to the part of the map you are looking at.</p>
            <div className="flex flex-wrap gap-2">
              <Button size="sm" variant="secondary" onClick={onUseMap}><MapIcon /> Use the map</Button>
              <Button size="sm" variant="ghost" onClick={onLocate}><LocateFixed /> Try my location again</Button>
            </div>
          </div>
        ) : (
          // Some browsers never answer when their question is dismissed, so nobody has to wait for it.
          <div className="space-y-3 text-sm">
            <p className="text-muted-foreground" role="status">Finding your location…</p>
            <Button size="sm" variant="ghost" onClick={onUseMap}><MapIcon /> Use the map instead</Button>
          </div>
        )
      ) : places.problem ? (
        <p className="text-sm text-muted-foreground" role="alert">
          Nearby places couldn&apos;t be loaded.{" "}
          <button type="button" className="font-medium text-primary hover:underline" onClick={places.reload}>Try again</button>
        </p>
      ) : !places.data ? (
        <div className="space-y-2" role="status" aria-label="Looking for the closest places">
          {[0, 1, 2, 3].map((i) => <Skeleton key={i} className="h-10 w-full" />)}
        </div>
      ) : (
        <div className="-mx-2 space-y-2">
          {GROUPS.map(({ kind, title }) => places.data![kind].length > 0 && (
            <section key={kind}>
              <h3 className="px-2 py-1 text-xs font-semibold text-muted-foreground">{title}</h3>
              <ul>
                {places.data![kind].map((n, i) => (
                  <li key={i}>
                    <button type="button" onClick={() => onPick(kind, n)} className="flex w-full items-center justify-between gap-3 rounded-md px-2 py-2 text-left hover:bg-surface-muted">
                      <span className="min-w-0">
                        <span className="block truncate text-sm">{placeTitle(kind, n.props)}</span>
                        <span className="block truncate text-xs text-muted-foreground">{String(n.props.place ?? "")}</span>
                      </span>
                      <span className="tabular shrink-0 text-xs text-muted-foreground">{formatDistance(n.distance)}</span>
                    </button>
                  </li>
                ))}
              </ul>
            </section>
          ))}
          {GROUPS.every(({ kind }) => !places.data![kind].length) && <p className="px-2 text-sm text-muted-foreground">Nothing is listed yet.</p>}
        </div>
      )}
    </MapPanel>
  );
}
