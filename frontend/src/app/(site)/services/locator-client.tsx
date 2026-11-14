"use client";

import Link from "next/link";
import { BadgeCheck, Clock, LocateFixed, Navigation, Phone } from "lucide-react";
import { useState } from "react";
import { useList } from "@/components/data/list-controls";
import { LazyResultsMap } from "@/components/map/lazy";
import type { ResultPoint } from "@/components/map/results-map";
import { Badge } from "@/components/ui/badge";
import { Button, buttonClass } from "@/components/ui/button";
import { formatDistance } from "@pawmap/shared/format";
import { toast } from "@/utils/toast";
import { cn, directionsUrl, telHref } from "@/utils";
import { Reveal } from "@/components/shared/reveal";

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
  const [loading, setLoading] = useState(false);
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
      loading={loading}
      onClick={() => {
        if (!("geolocation" in navigator)) {
          toast.warning("Your browser can't share its location.");
          return;
        }
        setLoading(true);
        navigator.geolocation.getCurrentPosition(
          (pos) => {
            setLoading(false);
            setParams({ near: `${pos.coords.latitude.toFixed(5)},${pos.coords.longitude.toFixed(5)}`, province: null });
          },
          () => {
            setLoading(false);
            toast.warning("Location access was blocked", { description: "Choose a province instead, or allow location access in your browser." });
          },
          { timeout: 10_000, maximumAge: 300_000 },
        );
      }}
    >
      {!loading && <LocateFixed />} Near me
    </Button>
  );
}

export function LocatorResults({ rows }: { rows: ResultRow[] }) {
  const [active, setActive] = useState<string | null>(null);
  const points: ResultPoint[] = rows.map((r) => ({
    id: r.id, lat: r.lat, lng: r.lng, label: r.name, kind: r.kind,
    href: r.kind === "shelter" ? `/services/shelters/${r.slug}` : `/services/vets/${r.slug}`,
  }));
  return (
    <div className="grid gap-4 lg:grid-cols-[1fr_minmax(0,42%)]">
      <ul className="space-y-3">
        {rows.map((r) => {
          const href = r.kind === "shelter" ? `/services/shelters/${r.slug}` : `/services/vets/${r.slug}`;
          return (
            <Reveal as="li" key={r.id} onMouseEnter={() => setActive(r.id)} onFocus={() => setActive(r.id)}>
              <div className={cn("card-lift rounded-2xl border bg-surface p-4 shadow-xs sm:p-5", active === r.id ? "border-primary/40" : "border-border")}>
              <div className="flex items-start justify-between gap-3">
                <div className="min-w-0">
                  <Link href={href} className="link-grow text-base font-semibold">{r.name}</Link>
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
              <div className="mt-4 flex flex-wrap gap-2">
                {r.phone && <a href={telHref(r.phone)} className={buttonClass("secondary", "sm")}><Phone /> {r.phone}</a>}
                <a href={directionsUrl(r.lat, r.lng)} target="_blank" rel="noreferrer" className={buttonClass("subtle", "sm")}><Navigation /> Directions</a>
                <Link href={href} className={buttonClass("ghost", "sm", "text-muted-foreground")}>Details</Link>
              </div>
              </div>
            </Reveal>
          );
        })}
      </ul>
      <div className="hidden lg:block">
        <div className="sticky top-[calc(var(--site-header)_+_1rem)] h-[calc(100dvh_-_var(--site-header)_-_2rem)] overflow-hidden rounded-2xl border border-border shadow-sm">
          <LazyResultsMap points={points} activeId={active} />
        </div>
      </div>
    </div>
  );
}
