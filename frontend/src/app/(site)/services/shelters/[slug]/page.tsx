import type { Metadata } from "next";
import Link from "next/link";
import { ExternalLink, Flag, Globe, Mail, Navigation, Phone } from "lucide-react";
import { ListingCard } from "@/components/shared/listing-card";
import { LazyPointMap } from "@/components/map/lazy";
import { VerificationBadge } from "@/components/shared/status";
import { Badge } from "@/components/ui/badge";
import { buttonClass } from "@/components/ui/button";
import { Panel, ProgressBar } from "@/components/ui/layout-bits";
import { ORG_TYPE_LABELS, PET_TYPES, SHELTER_SERVICE_LABELS } from "@pawmap/shared/constants";
import { formatDate, formatRelative } from "@pawmap/shared/format";
import type { ListingCard as Listing } from "@pawmap/shared/types";
import { directionsUrl, labelOf, telHref } from "@/utils";
import { api } from "@/services/api-client";
import { cache } from "react";
import { DetailTop } from "@/components/shared/share-button";

type ShelterPageData = { shelter: Shelter; listings: Listing[] };

type Shelter = {
  id: string; slug: string; name: string; org_type: string; description: string | null; address: string | null;
  latitude: number | null; longitude: number | null; phone: string | null; email: string | null; website: string | null;
  facebook_url: string | null; operating_hours: string | null; services: string[]; animals_accepted: string[];
  capacity_total: number | null; capacity_available: number | null; capacity_updated_at: Date | null; accepts_intake: boolean;
  verification_status: string; verified_at: Date | null; source_name: string | null; source_license: string | null;
  source_url: string | null; place: string | null;
};

/** The shelter page's data (once per request; also used for the page title). */
const load = cache((slug: string) => api<ShelterPageData>(`/api/directory/shelters/${encodeURIComponent(slug)}`));

export async function generateMetadata({ params }: { params: Promise<{ slug: string }> }): Promise<Metadata> {
  const { shelter: s } = await load((await params).slug);
  return { title: s?.name ?? "Shelter", description: s?.description ?? undefined };
}

export default async function ShelterPage({ params }: { params: Promise<{ slug: string }> }) {
  const { shelter: s, listings } = await load((await params).slug);
  const used = s.capacity_total && s.capacity_available !== null ? (s.capacity_total - s.capacity_available) / s.capacity_total : null;

  return (
    <div className="mx-auto max-w-6xl px-4 py-8 sm:px-6">
      <DetailTop href="/services?type=shelters" label="Shelters and rescue groups" share={s.name} />
      <div className="rise mt-2 flex flex-col gap-3 sm:flex-row sm:items-start sm:justify-between">
        <div>
          <h1 className="text-3xl font-bold sm:text-4xl">{s.name}</h1>
          <p className="mt-1 text-muted-foreground">{labelOf(ORG_TYPE_LABELS, s.org_type)}{s.place ? ` · ${s.place}` : ""}</p>
          <div className="mt-2 flex flex-wrap gap-1.5">
            <VerificationBadge value={s.verification_status} />
            {!s.accepts_intake && <Badge tone="warning">Not accepting new animals</Badge>}
          </div>
        </div>
        <Link href={`/feedback?target=shelter&id=${s.id}&label=${encodeURIComponent(s.name)}`} className={buttonClass("ghost", "sm", "text-muted-foreground")}>
          <Flag /> Suggest a correction
        </Link>
      </div>

      <div className="rise [--rise-delay:120ms] mt-6 grid gap-6 lg:grid-cols-[1.4fr_1fr]">
        <div className="space-y-6">
          {s.description && <Panel title="About"><p className="leading-relaxed">{s.description}</p></Panel>}
          {(s.services.length > 0 || s.animals_accepted.length > 0) && (
            <Panel title="Services">
              <div className="flex flex-wrap gap-1.5">
                {s.services.map((x) => <Badge key={x} tone="primary">{labelOf(SHELTER_SERVICE_LABELS, x)}</Badge>)}
              </div>
              {s.animals_accepted.length > 0 && (
                <p className="mt-3 text-sm text-muted-foreground">Cares for: {s.animals_accepted.map((a) => labelOf(PET_TYPES, a).toLowerCase()).join(", ")}</p>
              )}
            </Panel>
          )}
          {s.capacity_total !== null && (
            <Panel title="Space" description={s.capacity_updated_at ? `Updated ${formatRelative(s.capacity_updated_at)}` : undefined}>
              <div className="flex items-baseline justify-between text-sm">
                <span><span className="text-xl font-semibold">{s.capacity_available ?? "—"}</span> of {s.capacity_total} spaces open</span>
              </div>
              {used !== null && <ProgressBar className="mt-2" value={used} tone={used > 0.9 ? "danger" : used > 0.75 ? "warning" : "primary"} label="Capacity used" />}
            </Panel>
          )}
          {listings.length > 0 && (
            <section>
              <h2 className="mb-3 font-semibold">Animals for adoption</h2>
              <div className="grid grid-cols-2 gap-3 md:grid-cols-3">
                {listings.map((l) => <ListingCard key={l.id} listing={l} />)}
              </div>
            </section>
          )}
        </div>

        <div className="space-y-6">
          {s.latitude !== null && s.longitude !== null && (
            <Panel title="Location" bodyClassName="p-0">
              <LazyPointMap lat={s.latitude} lng={s.longitude} className="h-56 rounded-none" color="#1baf7a" />
              <div className="px-5 py-4 text-sm">
                {s.address && <p>{s.address}</p>}
                <a href={directionsUrl(s.latitude, s.longitude)} target="_blank" rel="noreferrer" className={buttonClass("secondary", "sm", "mt-3")}>
                  <Navigation /> Get directions
                </a>
              </div>
            </Panel>
          )}
          <Panel title="Contact">
            <ul className="space-y-2.5 text-sm">
              {s.operating_hours && <li><span className="text-muted-foreground">Hours: </span>{s.operating_hours}</li>}
              {s.phone && <li><a href={telHref(s.phone)} className="flex items-center gap-2 text-primary hover:underline"><Phone className="size-4" /> {s.phone}</a></li>}
              {s.email && <li><a href={`mailto:${s.email}`} className="flex items-center gap-2 text-primary hover:underline"><Mail className="size-4" /> {s.email}</a></li>}
              {s.website && <li><a href={s.website} target="_blank" rel="noreferrer" className="flex items-center gap-2 text-primary hover:underline"><Globe className="size-4" /> Website</a></li>}
              {s.facebook_url && <li><a href={s.facebook_url.startsWith("http") ? s.facebook_url : `https://facebook.com/${s.facebook_url}`} target="_blank" rel="noreferrer" className="flex items-center gap-2 text-primary hover:underline"><ExternalLink className="size-4" /> Facebook page</a></li>}
              {!s.phone && !s.email && !s.website && !s.facebook_url && <li className="text-muted-foreground">No contact details yet.</li>}
            </ul>
          </Panel>
          <p className="text-xs text-subtle-foreground">
            {s.verification_status === "verified" && s.verified_at ? `Verified by PawMap PH on ${formatDate(s.verified_at)}. ` : "Not yet verified by PawMap PH. "}
            {s.source_name && <>Source: {s.source_url ? <a className="underline" href={s.source_url} target="_blank" rel="noreferrer">{s.source_name}</a> : s.source_name}{s.source_license ? ` (${s.source_license})` : ""}.</>}
          </p>
        </div>
      </div>
    </div>
  );
}
