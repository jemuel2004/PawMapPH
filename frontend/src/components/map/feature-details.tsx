"use client";

import Link from "next/link";
import { ArrowRight, Copy, ExternalLink, Eye, Navigation, Phone, ShieldAlert, Siren } from "lucide-react";
import type { ReactNode } from "react";
import { IucnBadge, RescueStatusBadge, UrgencyBadge, VerificationBadge } from "@/components/shared/status";
import { Badge } from "@/components/ui/badge";
import { Button, buttonClass } from "@/components/ui/button";
import { Skeleton } from "@/components/ui/layout-bits";
import { useFetched } from "@/hooks/use-fetched";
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
import { formatCoordinate, formatDate, formatNumber, formatRelative } from "@pawmap/shared/format";
import { labelOf, streetViewUrl, telHref } from "@/utils";
import { toast } from "@/utils/toast";
import type { RouteTarget } from "./directions";
import type { PlaceLayer } from "./layers";
import { MapPanel } from "./map-panel";

type Coords = [lng: number, lat: number];
type Place = { kind: PlaceLayer; props: Record<string, unknown>; coords: Coords };

/** What the card shows. `back` is the list it was opened from. */
export type Selection =
  | { kind: "observation"; id: string; coords: Coords; back?: Selection }
  | { kind: "cell"; coords: Coords; z: number; count: number; query: string }
  | { kind: "several"; coords: Coords; places: Place[] }
  | (Place & { back?: Selection })
  | { kind: "here"; coords: Coords; name?: string; area?: string };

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
  verification_status: string;
  gridKm: number;
};

/** What the administrators' map adds to a record's card. `refresh` loads the record again after a change. */
export type RecordActions = (record: Pick<Observation, "id" | "verification_status">, refresh: () => void) => ReactNode;

/** What a place is called, on its card and in lists. */
export function placeTitle(layer: PlaceLayer, p: Record<string, unknown>) {
  if (layer === "rescues") return `Rescue case ${p.ref}`;
  if (layer === "lostfound" && !p.name) return `${labelOf(LF_KIND_LABELS, String(p.kind))} ${labelOf(PET_TYPES, String(p.animal)).toLowerCase()}`;
  return String(p.name);
}

/** A line about a place, under its name. */
export function placeSummary(layer: PlaceLayer, p: Record<string, unknown>) {
  if (layer === "rescues") return `${labelOf(RESCUE_ANIMAL_TYPES, String(p.animal))}, ${labelOf(RESCUE_SITUATIONS, String(p.situation)).toLowerCase()}`;
  if (layer === "lostfound") return `${labelOf(LF_KIND_LABELS, String(p.kind))} on ${formatDate(String(p.date))}`;
  return labelOf(layer === "shelters" ? ORG_TYPE_LABELS : SERVICE_TYPE_LABELS, String(p.type));
}

function Row({ label, children }: { label: string; children: ReactNode }) {
  if (children === null || children === undefined || children === "") return null;
  return (
    <div className="flex gap-3 py-1 text-sm">
      <dt className="w-24 shrink-0 text-muted-foreground">{label}</dt>
      <dd className="min-w-0 flex-1 break-words">{children}</dd>
    </div>
  );
}

const Actions = ({ children }: { children: ReactNode }) => <div className="mt-3 flex flex-wrap gap-2">{children}</div>;

function Failed({ children, onRetry }: { children: ReactNode; onRetry: () => void }) {
  return (
    <p className="text-sm text-muted-foreground" role="alert">
      {children} <button type="button" className="font-medium text-primary hover:underline" onClick={onRetry}>Try again</button>
    </p>
  );
}

function ObservationDetails({
  id,
  actions,
  precise,
  mayCorrect,
  ...panel
}: {
  id: string;
  actions?: RecordActions;
  precise: boolean;
  mayCorrect: boolean;
  onClose: () => void;
  onBack?: () => void;
}) {
  const { data, problem, reload } = useFetched<Observation>(`/api/records/${id}`);
  if (problem) {
    return (
      <MapPanel label="Wildlife record" title="Record unavailable" {...panel}>
        <Failed onRetry={reload}>This record couldn&apos;t be loaded. It may have been archived.</Failed>
      </MapPanel>
    );
  }
  if (!data) {
    return (
      <MapPanel label="Wildlife record" title={<Skeleton className="h-4 w-40" />} {...panel}>
        <div className="space-y-2" role="status" aria-label="Loading the record">
          <Skeleton className="h-28 w-full" />
          <Skeleton className="h-3 w-3/4" />
          <Skeleton className="h-3 w-1/2" />
        </div>
      </MapPanel>
    );
  }
  const title = data.common_name ?? data.scientific_name;
  const page = data.slug ? `/animals/${data.slug}` : null;
  const photo = data.image_url && (
    // eslint-disable-next-line @next/next/no-img-element
    <img src={data.image_url} alt={title} loading="lazy" referrerPolicy="no-referrer" className="aspect-[16/9] max-h-36 w-full bg-surface-sunken object-cover sm:max-h-none" />
  );
  return (
    <MapPanel
      label={`Wildlife record: ${title}`}
      title={page ? <Link href={page} className="hover:text-primary hover:underline">{title}</Link> : title}
      subtitle={data.common_name ? <i>{data.scientific_name}</i> : data.category}
      {...panel}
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
      <Actions>
        {page && !photo && <Link href={page} className={buttonClass("secondary", "sm")}>View animal page</Link>}
        {data.source_url && (
          <a href={data.source_url} target="_blank" rel="noreferrer" className={buttonClass("ghost", "sm")}>
            Original record <ExternalLink />
          </a>
        )}
        {mayCorrect && (
          <Link href={`/feedback?target=observation&id=${data.id}&label=${encodeURIComponent(title)}`} className={buttonClass("ghost", "sm", "text-muted-foreground")}>
            Report a problem
          </Link>
        )}
      </Actions>
      {actions && <div className="mt-3 border-t border-border pt-3">{actions(data, reload)}</div>}
    </MapPanel>
  );
}

/** A row of a list in the card; it opens what it names. */
function ListRow({ title, note, aside, onClick }: { title: string; note?: ReactNode; aside?: ReactNode; onClick: () => void }) {
  return (
    <li>
      <button type="button" onClick={onClick} className="flex w-full items-center justify-between gap-3 rounded-md px-2 py-2 text-left hover:bg-surface-muted">
        <span className="min-w-0">
          <span className="block truncate text-sm">{title}</span>
          {note && <span className="block truncate text-xs text-muted-foreground">{note}</span>}
        </span>
        {aside && <span className="shrink-0 text-xs text-subtle-foreground">{aside}</span>}
      </button>
    </li>
  );
}

type CellRecord = { id: string; name: string; scientific_name: string; observed_on: string | null };

/** Wildlife records that lie too close together to tell apart on the map. */
function CellList({ selection, onClose, onSelect }: { selection: Extract<Selection, { kind: "cell" }>; onClose: () => void; onSelect: (s: Selection) => void }) {
  const { coords, z, count, query } = selection;
  const { data: rows, problem, reload } = useFetched<CellRecord[]>(`/api/records/at?${query}&lng=${coords[0]}&lat=${coords[1]}&z=${z}`);
  return (
    <MapPanel label="Records here" title={`${formatNumber(count)} records here`} subtitle="Records too close together to separate on the map" onClose={onClose}>
      {problem ? (
        <Failed onRetry={reload}>These records couldn&apos;t be loaded.</Failed>
      ) : !rows ? (
        <div className="space-y-2" role="status" aria-label="Loading the records">{[0, 1, 2, 3].map((i) => <Skeleton key={i} className="h-8 w-full" />)}</div>
      ) : (
        <>
          <ul className="-mx-2 divide-y divide-border">
            {rows.map((r) => (
              <ListRow
                key={r.id}
                title={r.name}
                note={r.name !== r.scientific_name && <i>{r.scientific_name}</i>}
                aside={r.observed_on ? formatDate(r.observed_on) : "No date"}
                onClick={() => onSelect({ kind: "observation", id: r.id, coords, back: selection })}
              />
            ))}
          </ul>
          {count > rows.length && (
            <p className="mt-2 text-xs text-muted-foreground">Showing the {rows.length} most recent. Filter by species to narrow the list.</p>
          )}
        </>
      )}
    </MapPanel>
  );
}

/** Directions on this map, and Street View. */
function RouteActions({ coords: [lng, lat], name, onDirections }: { coords: Coords; name: string; onDirections: (t: RouteTarget) => void }) {
  return (
    <>
      <Button size="sm" variant="ghost" onClick={() => onDirections({ lat, lng, name })}><Navigation /> Directions</Button>
      <a href={streetViewUrl(lat, lng)} target="_blank" rel="noreferrer" className={buttonClass("ghost", "sm")}><Eye /> Street View</a>
    </>
  );
}

type Address = { outside?: boolean; label?: string | null; street?: string | null; area?: string | null };

/** A place found by name, or a pin dropped by right-click or long press: its address and what can be done there. */
function HereDetails({ selection, mayReport, onClose, onDirections }: {
  selection: Extract<Selection, { kind: "here" }>;
  mayReport: boolean;
  onClose: () => void;
  onDirections: (t: RouteTarget) => void;
}) {
  const { coords, name, area } = selection;
  const [lng, lat] = coords;
  const { data: address, problem } = useFetched<Address>(`/api/geo?op=address&lat=${lat}&lng=${lng}`);
  const copy = () =>
    navigator.clipboard
      .writeText(`${lat.toFixed(6)}, ${lng.toFixed(6)}`)
      .then(() => toast.success("Coordinates copied."))
      .catch(() => toast.error("Couldn't copy. Select the coordinates instead."));
  return (
    <MapPanel label={name ?? "Dropped pin"} title={name ?? "Dropped pin"} onClose={onClose}>
      <dl>
        <Row label="Address">
          {!address && !problem ? <Skeleton className="my-1 h-3.5 w-48" /> : address?.outside ? "Outside the Philippines" : (address?.label ?? area ?? "No address found here")}
        </Row>
        <Row label="Coordinates"><span className="tabular">{formatCoordinate(lat, lng)}</span></Row>
      </dl>
      <Actions>
        {mayReport && !address?.outside && (
          <Link href={`/report?lat=${lat.toFixed(6)}&lng=${lng.toFixed(6)}`} className={buttonClass("accent", "sm")}><Siren /> Report a rescue here</Link>
        )}
        <RouteActions coords={coords} name={name ?? address?.street ?? address?.area ?? "the dropped pin"} onDirections={onDirections} />
        <Button size="sm" variant="ghost" onClick={copy}><Copy /> Copy coordinates</Button>
      </Actions>
    </MapPanel>
  );
}

/** A rescue case, lost or found pet, shelter or clinic. Its marker carries everything the card shows. */
function PlaceDetails({ place, precise, onClose, onBack, onDirections }: {
  place: Place;
  precise: boolean;
  onClose: () => void;
  onBack?: () => void;
  onDirections: (t: RouteTarget) => void;
}) {
  const { kind, coords } = place;
  const p = place.props as Record<string, string | number | boolean | null>;
  const title = placeTitle(kind, p);
  const panel = { label: title, title, onClose, onBack };

  if (kind === "rescues") {
    return (
      <MapPanel {...panel} subtitle={`Reported ${formatRelative(String(p.created))}`}>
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
          <Actions>
            <Link href={`/admin/rescues/${p.id}`} className={buttonClass("secondary", "sm")}>Open case</Link>
            <RouteActions coords={coords} name={`case ${p.ref}`} onDirections={onDirections} />
          </Actions>
        ) : (
          <p className="mt-2 text-xs text-muted-foreground">Shown at an approximate location to protect the people involved.</p>
        )}
      </MapPanel>
    );
  }

  if (kind === "lostfound") {
    return (
      <MapPanel {...panel} subtitle={placeSummary(kind, p)}>
        {p.photo && (
          // eslint-disable-next-line @next/next/no-img-element
          <img src={`/api/files/${p.photo}`} alt={title} loading="lazy" className="mb-3 aspect-[4/3] max-h-40 w-full rounded-md bg-surface-sunken object-cover sm:max-h-none" />
        )}
        <div className="mb-2"><Badge tone={p.kind === "lost" ? "serious" : "info"}>{labelOf(LF_KIND_LABELS, String(p.kind))}</Badge></div>
        <dl>
          <Row label="Animal">{[labelOf(PET_TYPES, String(p.animal)), p.breed].filter(Boolean).join(" · ")}</Row>
          <Row label="Color">{p.color}</Row>
          <Row label="Area">{p.place}</Row>
        </dl>
        <Actions><Link href={`/lost-found/${p.id}`} className={buttonClass("secondary", "sm")}>View details and contact</Link></Actions>
      </MapPanel>
    );
  }

  const isShelter = kind === "shelters";
  return (
    <MapPanel {...panel} subtitle={placeSummary(kind, p)}>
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
      <Actions>
        <Link href={isShelter ? `/services/shelters/${p.slug}` : `/services/vets/${p.slug}`} className={buttonClass("secondary", "sm")}>View details</Link>
        {!isShelter && p.phone && <a href={telHref(String(p.phone))} className={buttonClass("ghost", "sm")}><Phone /> Call</a>}
        <RouteActions coords={coords} name={title} onDirections={onDirections} />
      </Actions>
    </MapPanel>
  );
}

/** The card for whatever was chosen on the map. */
export function FeatureDetails({
  selection,
  precise,
  may,
  observationActions,
  onClose,
  onSelect,
  onDirections,
}: {
  selection: Selection;
  /** The viewer sees exact places. */
  precise: boolean;
  may: { report: boolean; correct: boolean };
  observationActions?: RecordActions;
  onClose: () => void;
  onSelect: (s: Selection) => void;
  onDirections: (target: RouteTarget) => void;
}) {
  const back = "back" in selection ? selection.back : undefined;
  const onBack = back && (() => onSelect(back));
  switch (selection.kind) {
    case "here":
      return <HereDetails selection={selection} mayReport={may.report} onClose={onClose} onDirections={onDirections} />;
    case "cell":
      return <CellList selection={selection} onClose={onClose} onSelect={onSelect} />;
    case "observation":
      return <ObservationDetails id={selection.id} actions={observationActions} precise={precise} mayCorrect={may.correct} onClose={onClose} onBack={onBack} />;
    case "several":
      return (
        <MapPanel label="Places here" title={`${selection.places.length} places here`} subtitle="They share the same spot on the map" onClose={onClose}>
          <ul className="-mx-2 divide-y divide-border">
            {selection.places.map((place, i) => (
              <ListRow key={i} title={placeTitle(place.kind, place.props)} note={placeSummary(place.kind, place.props)} onClick={() => onSelect({ ...place, back: selection })} />
            ))}
          </ul>
        </MapPanel>
      );
    default:
      return <PlaceDetails place={selection} precise={precise} onClose={onClose} onBack={onBack} onDirections={onDirections} />;
  }
}
