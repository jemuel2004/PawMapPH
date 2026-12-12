"use client";

import Link from "next/link";
import { BadgeCheck, Clock, List, LocateFixed, Map as MapIcon, Navigation, Phone } from "lucide-react";
import { useState } from "react";
import { useList } from "@/components/data/list-controls";
import { LazyResultsMap } from "@/components/map/lazy";
import type { ResultPoint } from "@/components/map/results-map";
import { Badge } from "@/components/ui/badge";
import { Button, buttonClass } from "@/components/ui/button";
import { useMediaQuery } from "@/hooks/use-media-query";
import { useMyLocation } from "@/hooks/use-my-location";
import { formatDistance } from "@pawmap/shared/format";
import { cn, directionsUrl, telHref } from "@/utils";

export type ResultRow = {
  id: string;
  kind: "shelter" | "service";
  slug: string;
  name: string;
  type_label: string;
  verified: boolean;
  address: string | null;
  place: string | null;
  phone: string | null;
  hours: string | null;
  open24: boolean;
  lat: number;
  lng: number;
  distance_m: number | null;
};

export function NearMeButton() {
  const { params, setParams } = useList();
  const { locating, locate } = useMyLocation({ coarse: true });
  const active = Boolean(params.get("near"));
  if (active) {
    return (
      <Button variant="secondary" onClick={() => setParams({ near: null })}>
        <LocateFixed className="text-primary" /> Sorted by distance · clear
      </Button>
    );
  }
  return (
    <Button
      variant="secondary"
      loading={locating}
      onClick={() => locate(({ lat, lng }) => setParams({ near: `${lat.toFixed(5)},${lng.toFixed(5)}`, province: null }))}
    >
      {!locating && <LocateFixed />} Near me
    </Button>
  );
}

/** The places found, beside their map; on phones a button switches between the two. */
export function LocatorResults({ rows }: { rows: ResultRow[] }) {
  const [active, setActive] = useState<string | null>(null);
  const [mapOpen, setMapOpen] = useState(false);
  const wide = useMediaQuery("(min-width: 64rem)");
  const points: ResultPoint[] = rows.map((r) => ({
    id: r.id, lat: r.lat, lng: r.lng, label: r.name, kind: r.kind,
    href: r.kind === "shelter" ? `/services/shelters/${r.slug}` : `/services/vets/${r.slug}`,
  }));
  return (
    <div className="grid gap-4 lg:grid-cols-[1fr_minmax(0,42%)]">
      <Button variant="secondary" className="lg:hidden" onClick={() => setMapOpen((v) => !v)}>
        {mapOpen ? <><List /> Show the list</> : <><MapIcon /> Show on the map</>}
      </Button>
      <ul className={cn("space-y-3", mapOpen && "max-lg:hidden")}>
        {rows.map((r) => {
          const href = r.kind === "shelter" ? `/services/shelters/${r.slug}` : `/services/vets/${r.slug}`;
          return (
            <li
              key={r.id}
              onMouseEnter={() => setActive(r.id)}
              onFocus={() => setActive(r.id)}
              className={cn("rounded-2xl border bg-surface p-4 shadow-xs transition-colors duration-150 sm:p-5", active === r.id ? "border-primary/50" : "border-border")}
            >
              <div className="flex items-start justify-between gap-3">
                <div className="min-w-0">
                  <Link href={href} className="text-base font-semibold hover:underline">{r.name}</Link>
                  <p className="mt-0.5 text-sm text-muted-foreground">{r.type_label}{r.place ? ` · ${r.place}` : ""}</p>
                </div>
                <div className="flex shrink-0 flex-col items-end gap-1">
                  {r.verified && <Badge tone="success" icon={<BadgeCheck />}>Verified</Badge>}
                  {r.distance_m !== null && <span className="tabular text-xs text-muted-foreground">{formatDistance(r.distance_m)}</span>}
                </div>
              </div>
              {r.address && <p className="mt-2 text-sm">{r.address}</p>}
              {(r.open24 || r.hours) && (
                <p className={cn("mt-2 flex items-center gap-1.5 text-sm", r.open24 ? "font-medium text-info-foreground" : "text-muted-foreground")}>
                  <Clock className="size-4 shrink-0" /> {r.open24 ? "Open 24 hours" : r.hours}
                </p>
              )}
              <div className="mt-3 flex flex-wrap gap-2">
                {r.phone && <a href={telHref(r.phone)} className={buttonClass("secondary", "sm")}><Phone /> {r.phone}</a>}
                <a href={directionsUrl(r.lat, r.lng)} target="_blank" rel="noreferrer" className={buttonClass("ghost", "sm")}><Navigation /> Directions</a>
              </div>
            </li>
          );
        })}
      </ul>
      {wide ? (
        <div className="sticky top-[calc(var(--site-header)_+_1rem)] h-[calc(100dvh_-_var(--site-header)_-_2rem)] overflow-hidden rounded-2xl border border-border shadow-sm">
          <LazyResultsMap points={points} activeId={active} embedded={false} />
        </div>
      ) : mapOpen ? (
        <div className="h-[65dvh] min-h-80 overflow-hidden rounded-2xl border border-border shadow-sm">
          <LazyResultsMap points={points} />
        </div>
      ) : null}
    </div>
  );
}
