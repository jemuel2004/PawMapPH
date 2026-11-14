"use client";

import Link from "next/link";
import { ArrowRight, Copy, ExternalLink, Eye, Navigation, Phone, ShieldAlert, Siren, X } from "lucide-react";
import { useEffect, useState, type ReactNode } from "react";
import { Badge } from "@/components/ui/badge";
import { buttonClass } from "@/components/ui/button";
import { Skeleton } from "@/components/ui/layout-bits";
import { IucnBadge, RescueStatusBadge, UrgencyBadge, VerificationBadge } from "@/components/shared/status";
import {
  BASIS_OF_RECORD_LABELS,
  LF_KIND_LABELS,
  ORG_TYPE_LABELS,
  PET_TYPES,
  RESCUE_ANIMAL_TYPES,
  RESCUE_OUTCOME_LABELS,
  RESCUE_SITUATIONS,
  SERVICE_TYPE_LABELS,
} from "@pawmap/shared/constants";
import { formatDate, formatRelative } from "@pawmap/shared/format";
import { Button } from "@/components/ui/button";
import { directionsUrl, labelOf, streetViewUrl, telHref } from "@/utils";
import { formatCoordinate } from "@pawmap/shared/format";
import { toast } from "@/utils/toast";
import type { RouteTarget } from "./directions";

export type Selection =
  | { kind: "observation"; id: string; back?: Selection }
  | { kind: "cell"; lng: number; lat: number; z: number; count: number; query: string }
  | { kind: "rescues" | "lostfound" | "shelters" | "services"; props: Record<string, unknown>; coords: [number, number] }
  | { kind: "here"; coords: [number, number] };

type Observation = {
  id: string;
  scientific_name: string;
  common_name: string | null;
  slug: string | null;
  iucn_status: string | null;
  image_url: string | null;
  observed_on: string | null;
  basis_of_record: string | null;
  is_sensitive: boolean;
  individual_count: number | null;
  source_name: string | null;
  license: string | null;
  source_url: string | null;
  recorded_by: string | null;
  category: string | null;
  place: string | null;
  locality: string | null;
  gridKm: number;
};

function Row({ label, children }: { label: string; children: ReactNode }) {
  if (children === null || children === undefined || children === "") return null;
  return (
    <div className="flex gap-3 py-1 text-sm">
      <dt className="w-24 shrink-0 text-muted-foreground">{label}</dt>
      <dd className="min-w-0 flex-1 break-words">{children}</dd>
    </div>
  );
}

function Card({ title, subtitle, onClose, children }: { title: ReactNode; subtitle?: ReactNode; onClose: () => void; children: ReactNode }) {
  return (
    <div className="max-h-[60dvh] animate-fade-up overflow-y-auto rounded-xl border border-border bg-surface shadow-lg" role="dialog" aria-label="Selected place details">
      <div className="sticky top-0 flex items-start justify-between gap-2 border-b border-border bg-surface px-4 py-3">
        <div className="min-w-0">
          <h3 className="text-sm font-semibold leading-snug">{title}</h3>
          {subtitle && <div className="mt-0.5 text-xs text-muted-foreground">{subtitle}</div>}
        </div>
        <button onClick={onClose} className="-mr-1 rounded-md p-1 text-subtle-foreground hover:bg-surface-muted hover:text-foreground" aria-label="Close details">
          <X className="size-4" />
        </button>
      </div>
      <div className="px-4 py-3">{children}</div>
    </div>
  );
}

function ObservationDetails({ id, onClose, actions, precise }: { id: string; onClose: () => void; actions?: (id: string, refresh: () => void) => ReactNode; precise: boolean }) {
  const [version, setVersion] = useState(0);
  // The loaded record is tagged with the request it answers; a new id or refresh shows loading.
  const request = `${id}:${version}`;
  const [loaded, setLoaded] = useState<{ request: string; data: Observation | null; error: boolean } | null>(null);
  const data = loaded?.request === request ? loaded.data : null;
  const error = loaded?.request === request && loaded.error;
  useEffect(() => {
    let alive = true;
    fetch(`/api/records/${id}`)
      .then((r) => (r.ok ? r.json() : Promise.reject()))
      .then((d) => alive && setLoaded({ request, data: d, error: false }))
      .catch(() => alive && setLoaded({ request, data: null, error: true }));
    return () => {
      alive = false;
    };
  }, [id, request]);

  if (error) {
    return (
      <Card title="Record unavailable" onClose={onClose}>
        <p className="text-sm text-muted-foreground">This record could not be loaded. It may have been archived.</p>
      </Card>
    );
  }
  if (!data) {
    return (
      <Card title={<Skeleton className="h-4 w-40" />} onClose={onClose}>
        <div className="space-y-2">
          <Skeleton className="h-28 w-full" />
          <Skeleton className="h-3 w-3/4" />
          <Skeleton className="h-3 w-1/2" />
        </div>
      </Card>
    );
  }
  const title = data.common_name ?? data.scientific_name;
  const page = data.slug ? `/animals/${data.slug}` : null;
  // eslint-disable-next-line @next/next/no-img-element
  const photo = data.image_url && <img src={data.image_url} alt={title} loading="lazy" referrerPolicy="no-referrer" className="aspect-[16/9] w-full bg-surface-sunken object-cover transition-transform duration-300 group-hover:scale-[1.03]" />;
  return (
    <Card
      // The photo and the name lead to the animal's page.
      title={page ? <Link href={page} className="hover:text-primary hover:underline">{title}</Link> : title}
      subtitle={data.common_name ? <i>{data.scientific_name}</i> : data.category}
      onClose={onClose}
    >
      {photo && (page ? (
        <Link href={page} className="group relative mb-3 block overflow-hidden rounded-md" aria-label={`View ${title}`}>
          {photo}
          <span className="absolute bottom-2 right-2 inline-flex items-center gap-1 rounded-full bg-black/60 px-2.5 py-1 text-2xs font-medium text-white backdrop-blur-sm">
            View animal <ArrowRight className="size-3" aria-hidden />
          </span>
        </Link>
      ) : (
        <div className="mb-3 overflow-hidden rounded-md">{photo}</div>
      ))}
      <div className="mb-2 flex flex-wrap gap-1.5">
        <IucnBadge value={data.iucn_status} />
        {data.is_sensitive && !precise && <Badge tone="warning" icon={<ShieldAlert />}>Location generalized</Badge>}
      </div>
      <dl>
        <Row label="Observed">{data.observed_on ? formatDate(data.observed_on) : "Date not recorded"}</Row>
        <Row label="Where">{data.place || (data.is_sensitive && !precise ? `Within about ${data.gridKm} km` : null)}</Row>
        <Row label="Locality">{data.locality}</Row>
        <Row label="Count">{data.individual_count}</Row>
        <Row label="Record type">{data.basis_of_record ? (BASIS_OF_RECORD_LABELS[data.basis_of_record] ?? data.basis_of_record) : null}</Row>
        <Row label="Recorded by">{data.recorded_by}</Row>
        <Row label="Source">{[data.source_name, data.license].filter(Boolean).join(" · ")}</Row>
      </dl>
      <div className="mt-3 flex flex-wrap gap-2">
        {page && <Link href={page} className={buttonClass("secondary", "sm")}>View animal page</Link>}
        {data.source_url && (
          <a href={data.source_url} target="_blank" rel="noreferrer" className={buttonClass("ghost", "sm")}>
            Original record <ExternalLink />
          </a>
        )}
        <Link href={`/feedback?target=observation&id=${data.id}&label=${encodeURIComponent(title)}`} className={buttonClass("ghost", "sm", "text-muted-foreground")}>
          Report a problem
        </Link>
      </div>
      {actions && <div className="mt-3 border-t border-border pt-3">{actions(data.id, () => setVersion((v) => v + 1))}</div>}
    </Card>
  );
}

type CellRecord = { id: string; name: string; scientific_name: string; observed_on: string | null; is_sensitive: boolean };

function CellList({ selection, onClose, onSelect }: { selection: Extract<Selection, { kind: "cell" }>; onClose: () => void; onSelect: (s: Selection) => void }) {
  const [rows, setRows] = useState<CellRecord[] | null>(null);
  const [error, setError] = useState(false);
  useEffect(() => {
    let alive = true;
    const qs = new URLSearchParams(selection.query);
    qs.set("lng", String(selection.lng));
    qs.set("lat", String(selection.lat));
    qs.set("z", String(selection.z));
    fetch(`/api/records/at?${qs}`)
      .then((r) => (r.ok ? r.json() : Promise.reject()))
      .then((d) => alive && setRows(d))
      .catch(() => alive && setError(true));
    return () => {
      alive = false;
    };
  }, [selection]);
  return (
    <Card title={`${selection.count.toLocaleString()} records here`} subtitle="Records too close together to separate on the map" onClose={onClose}>
      {error ? (
        <p className="text-sm text-muted-foreground">Couldn&apos;t load these records. Try again.</p>
      ) : !rows ? (
        <div className="space-y-2">{[0, 1, 2, 3].map((i) => <Skeleton key={i} className="h-8 w-full" />)}</div>
      ) : (
        <>
          <ul className="-mx-2 divide-y divide-border">
            {rows.map((r) => (
              <li key={r.id}>
                <button
                  onClick={() => onSelect({ kind: "observation", id: r.id, back: selection })}
                  className="flex w-full items-baseline justify-between gap-3 rounded-md px-2 py-2 text-left hover:bg-surface-muted"
                >
                  <span className="min-w-0">
                    <span className="block truncate text-sm">{r.name}</span>
                    {r.name !== r.scientific_name && <span className="block truncate text-xs italic text-muted-foreground">{r.scientific_name}</span>}
                  </span>
                  <span className="shrink-0 text-xs text-subtle-foreground">{r.observed_on ? formatDate(r.observed_on) : "No date"}</span>
                </button>
              </li>
            ))}
          </ul>
          {selection.count > rows.length && (
            <p className="mt-2 text-xs text-muted-foreground">Showing the {rows.length} most recent. Filter by species to narrow the list.</p>
          )}
        </>
      )}
    </Card>
  );
}

/** Directions (in-app when available, else Google Maps) and Street View for a place. */
function RouteActions({ lat, lng, name, onDirections }: { lat: number; lng: number; name: string; onDirections?: (t: RouteTarget) => void }) {
  return (
    <>
      {onDirections ? (
        <Button size="sm" variant="ghost" onClick={() => onDirections({ lat, lng, name })}><Navigation /> Directions</Button>
      ) : (
        <a href={directionsUrl(lat, lng)} target="_blank" rel="noreferrer" className={buttonClass("ghost", "sm")}><Navigation /> Directions</a>
      )}
      <a href={streetViewUrl(lat, lng)} target="_blank" rel="noreferrer" className={buttonClass("ghost", "sm")}><Eye /> Street View</a>
    </>
  );
}

type Address = { outside?: boolean; label?: string | null; street?: string | null; landmark?: string | null; area?: string | null };

/** A dropped pin (right-click or long-press): its address, coordinates and what you can do there. */
function HereDetails({ coords, onClose, onDirections }: { coords: [number, number]; onClose: () => void; onDirections?: (t: RouteTarget) => void }) {
  const [lng, lat] = coords;
  const key = coords.join(",");
  const [loaded, setLoaded] = useState<{ key: string; data: Address | null } | null>(null);
  const address = loaded?.key === key ? loaded : null;
  useEffect(() => {
    let alive = true;
    fetch(`/api/geo?op=address&lat=${lat}&lng=${lng}`)
      .then((r) => (r.ok ? r.json() : Promise.reject()))
      .then((d: Address) => alive && setLoaded({ key, data: d }))
      .catch(() => alive && setLoaded({ key, data: null }));
    return () => {
      alive = false;
    };
  }, [key, lat, lng]);
  const copy = () =>
    navigator.clipboard
      .writeText(`${lat.toFixed(6)}, ${lng.toFixed(6)}`)
      .then(() => toast.success("Coordinates copied."))
      .catch(() => toast.error("Couldn't copy. Select the coordinates instead."));
  const label = address?.data?.outside ? "Outside the Philippines" : (address?.data?.label ?? null);
  return (
    <Card title="Dropped pin" subtitle={<span className="tabular">{formatCoordinate(lat, lng)}</span>} onClose={onClose}>
      <dl>
        <Row label="Address">{!address ? <Skeleton className="h-3.5 w-48" /> : (label ?? "No address found here")}</Row>
      </dl>
      <div className="mt-3 flex flex-wrap gap-2">
        {!address?.data?.outside && (
          <Link href={`/report?lat=${lat.toFixed(6)}&lng=${lng.toFixed(6)}`} className={buttonClass("accent", "sm")}><Siren /> Report a rescue here</Link>
        )}
        <RouteActions lat={lat} lng={lng} name={address?.data?.street ?? address?.data?.area ?? "the dropped pin"} onDirections={onDirections} />
        <Button size="sm" variant="ghost" onClick={copy}><Copy /> Copy coordinates</Button>
      </div>
    </Card>
  );
}

export function FeatureDetails({
  selection,
  onClose,
  onSelect,
  observationActions,
  precise,
  onDirections,
}: {
  selection: Selection;
  onClose: () => void;
  onSelect: (s: Selection) => void;
  observationActions?: (id: string, refresh: () => void) => ReactNode;
  precise: boolean;
  /** Opens in-app directions; without it, Directions opens Google Maps. */
  onDirections?: (target: RouteTarget) => void;
}) {
  if (selection.kind === "here") {
    return <HereDetails coords={selection.coords} onClose={onClose} onDirections={onDirections} />;
  }
  if (selection.kind === "cell") {
    return <CellList selection={selection} onClose={onClose} onSelect={onSelect} />;
  }
  if (selection.kind === "observation") {
    return (
      <div>
        {selection.back && (
          <button
            onClick={() => onSelect(selection.back!)}
            className="mb-2 inline-flex items-center gap-1 rounded-md bg-surface px-2.5 py-1 text-xs font-medium shadow-sm hover:bg-surface-muted"
          >
            ← Back to the list
          </button>
        )}
        <ObservationDetails id={selection.id} onClose={onClose} actions={observationActions} precise={precise} />
      </div>
    );
  }
  const p = selection.props as Record<string, string | number | boolean | null>;
  const [lng, lat] = selection.coords;

  if (selection.kind === "rescues") {
    return (
      <Card title={`Rescue case ${p.ref}`} subtitle={`Reported ${formatRelative(String(p.created))}`} onClose={onClose}>
        <div className="mb-2 flex flex-wrap gap-1.5">
          <RescueStatusBadge value={String(p.status)} />
          <UrgencyBadge value={String(p.urgency)} />
        </div>
        <dl>
          <Row label="Animal">{labelOf(RESCUE_ANIMAL_TYPES, String(p.animal))}</Row>
          <Row label="Situation">{labelOf(RESCUE_SITUATIONS, String(p.situation))}</Row>
          <Row label="Area">{p.place}</Row>
          {p.outcome && <Row label="Outcome">{labelOf(RESCUE_OUTCOME_LABELS, String(p.outcome))}</Row>}
        </dl>
        {precise && p.id ? (
          <div className="mt-3 flex gap-2">
            <Link href={`/admin/rescues/${p.id}`} className={buttonClass("secondary", "sm")}>Open case</Link>
            <RouteActions lat={lat} lng={lng} name={`case ${p.ref}`} onDirections={onDirections} />
          </div>
        ) : (
          <p className="mt-2 text-xs text-muted-foreground">Shown at an approximate location to protect the people involved.</p>
        )}
      </Card>
    );
  }

  if (selection.kind === "lostfound") {
    const name = p.name ? String(p.name) : `${labelOf(LF_KIND_LABELS, String(p.kind))} ${labelOf(PET_TYPES, String(p.animal)).toLowerCase()}`;
    return (
      <Card title={name} subtitle={`${labelOf(LF_KIND_LABELS, String(p.kind))} on ${formatDate(String(p.date))}`} onClose={onClose}>
        {p.photo && (
          // eslint-disable-next-line @next/next/no-img-element
          <img src={`/api/files/${p.photo}`} alt={name} loading="lazy" className="mb-3 aspect-[4/3] w-full rounded-md bg-surface-sunken object-cover" />
        )}
        <div className="mb-2"><Badge tone={p.kind === "lost" ? "serious" : "info"}>{labelOf(LF_KIND_LABELS, String(p.kind))}</Badge></div>
        <dl>
          <Row label="Animal">{[labelOf(PET_TYPES, String(p.animal)), p.breed].filter(Boolean).join(" · ")}</Row>
          <Row label="Color">{p.color}</Row>
          <Row label="Area">{p.place}</Row>
        </dl>
        <Link href={`/lost-found/${p.id}`} className={buttonClass("secondary", "sm", "mt-3")}>View details and contact</Link>
      </Card>
    );
  }

  const isShelter = selection.kind === "shelters";
  return (
    <Card
      title={String(p.name)}
      subtitle={isShelter ? labelOf(ORG_TYPE_LABELS, String(p.type)) : labelOf(SERVICE_TYPE_LABELS, String(p.type))}
      onClose={onClose}
    >
      <div className="mb-2 flex flex-wrap gap-1.5">
        <VerificationBadge value={p.verified ? "verified" : "pending"} />
        {!isShelter && p.open24 && <Badge tone="info">Open 24 hours</Badge>}
        {isShelter && p.intake === false && <Badge tone="warning">Not accepting intake</Badge>}
      </div>
      <dl>
        <Row label="Address">{p.address}</Row>
        <Row label="Area">{p.place}</Row>
        {isShelter && p.available !== null && p.available !== undefined && <Row label="Space">{`${p.available} available`}</Row>}
      </dl>
      <div className="mt-3 flex flex-wrap gap-2">
        <Link href={isShelter ? `/services/shelters/${p.slug}` : `/services/vets/${p.slug}`} className={buttonClass("secondary", "sm")}>View details</Link>
        {!isShelter && p.phone && <a href={telHref(String(p.phone))} className={buttonClass("ghost", "sm")}><Phone /> Call</a>}
        <RouteActions lat={lat} lng={lng} name={String(p.name)} onDirections={onDirections} />
      </div>
    </Card>
  );
}
