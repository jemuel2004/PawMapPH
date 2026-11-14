import type { Metadata } from "next";
import Link from "next/link";
import { ExternalLink, Flag, Globe, Mail, Navigation, Phone } from "lucide-react";
import { LazyPointMap } from "@/components/map/lazy";
import { VerificationBadge } from "@/components/shared/status";
import { Badge } from "@/components/ui/badge";
import { buttonClass } from "@/components/ui/button";
import { Panel } from "@/components/ui/layout-bits";
import { SERVICE_TYPE_LABELS, VET_OFFERING_LABELS } from "@pawmap/shared/constants";
import { formatDate } from "@pawmap/shared/format";
import { directionsUrl, labelOf, telHref } from "@/utils";
import { api } from "@/services/api-client";
import { cache } from "react";
import { DetailTop } from "@/components/shared/share-button";

type ServicePageData = { service: Service; nearby: { slug: string; name: string; service_type: string; distance_km: number }[] };

type Service = {
  id: number; slug: string; name: string; service_type: string; description: string | null; address: string | null;
  latitude: number; longitude: number; phone: string | null; email: string | null; website: string | null;
  facebook_url: string | null; operating_hours: string | null; is_24_hours: boolean; emergency_services: boolean;
  services_offered: string[]; verification_status: string; verified_at: Date | null; last_confirmed_at: Date | null;
  source_name: string | null; source_license: string | null; source_url: string | null; place: string | null;
};

/** The service page's data (once per request; also used for the page title). */
const load = cache((slug: string) => api<ServicePageData>(`/api/directory/services/${encodeURIComponent(slug)}`));

export async function generateMetadata({ params }: { params: Promise<{ slug: string }> }): Promise<Metadata> {
  const { service: v } = await load((await params).slug);
  return { title: v?.name ?? "Veterinary service" };
}

export default async function VetPage({ params }: { params: Promise<{ slug: string }> }) {
  const { service: v, nearby } = await load((await params).slug);

  return (
    <div className="mx-auto max-w-6xl px-4 py-8 sm:px-6">
      <DetailTop href="/services?type=vets" label="Veterinary services" share={v.name} />
      <div className="rise mt-2 flex flex-col gap-3 sm:flex-row sm:items-start sm:justify-between">
        <div>
          <h1 className="text-3xl font-bold sm:text-4xl">{v.name}</h1>
          <p className="mt-1 text-muted-foreground">{labelOf(SERVICE_TYPE_LABELS, v.service_type)}{v.place ? ` · ${v.place}` : ""}</p>
          <div className="mt-2 flex flex-wrap gap-1.5">
            <VerificationBadge value={v.verification_status} />
            {v.is_24_hours && <Badge tone="info">Open 24 hours</Badge>}
            {v.emergency_services && <Badge tone="danger">Emergency care</Badge>}
          </div>
        </div>
        <Link href={`/feedback?target=vet_service&id=${v.id}&label=${encodeURIComponent(v.name)}`} className={buttonClass("ghost", "sm", "text-muted-foreground")}>
          <Flag /> Suggest a correction
        </Link>
      </div>

      <div className="rise [--rise-delay:120ms] mt-6 grid gap-6 lg:grid-cols-[1.4fr_1fr]">
        <div className="space-y-6">
          <Panel title="Location" bodyClassName="p-0">
            <LazyPointMap lat={v.latitude} lng={v.longitude} className="h-72 rounded-none" color="#6250d6" />
            <div className="flex flex-col gap-3 px-5 py-4 text-sm sm:flex-row sm:items-center sm:justify-between">
              <p>{v.address ?? v.place ?? "Address not listed"}</p>
              <a href={directionsUrl(v.latitude, v.longitude)} target="_blank" rel="noreferrer" className={buttonClass("secondary", "sm", "shrink-0")}><Navigation /> Directions</a>
            </div>
          </Panel>
          {v.description && <Panel title="About"><p className="leading-relaxed">{v.description}</p></Panel>}
          {v.services_offered.length > 0 && (
            <Panel title="Services offered">
              <div className="flex flex-wrap gap-1.5">
                {v.services_offered.map((x) => <Badge key={x} tone="primary">{labelOf(VET_OFFERING_LABELS, x)}</Badge>)}
              </div>
              <p className="mt-3 text-xs text-muted-foreground">Based on the listing. Confirm with the clinic before visiting.</p>
            </Panel>
          )}
        </div>
        <div className="space-y-6">
          <Panel title="Contact">
            <ul className="space-y-2.5 text-sm">
              <li><span className="text-muted-foreground">Hours: </span>{v.is_24_hours ? "Open 24 hours" : v.operating_hours ?? "Not listed"}</li>
              {v.phone && <li><a href={telHref(v.phone)} className="flex items-center gap-2 text-primary hover:underline"><Phone className="size-4" /> {v.phone}</a></li>}
              {v.email && <li><a href={`mailto:${v.email}`} className="flex items-center gap-2 text-primary hover:underline"><Mail className="size-4" /> {v.email}</a></li>}
              {v.website && <li><a href={v.website} target="_blank" rel="noreferrer" className="flex items-center gap-2 text-primary hover:underline"><Globe className="size-4" /> Website</a></li>}
              {v.facebook_url && <li><a href={v.facebook_url.startsWith("http") ? v.facebook_url : `https://facebook.com/${v.facebook_url}`} target="_blank" rel="noreferrer" className="flex items-center gap-2 text-primary hover:underline"><ExternalLink className="size-4" /> Facebook page</a></li>}
            </ul>
          </Panel>
          {nearby.length > 0 && (
            <Panel title="Other services within 10 km" bodyClassName="p-0">
              <ul className="divide-y divide-border">
                {nearby.map((n) => (
                  <li key={n.slug}>
                    <Link href={`/services/vets/${n.slug}`} className="flex items-center justify-between gap-3 px-5 py-2.5 text-sm hover:bg-surface-muted">
                      <span className="min-w-0 truncate">{n.name}</span>
                      <span className="tabular shrink-0 text-xs text-muted-foreground">{n.distance_km} km</span>
                    </Link>
                  </li>
                ))}
              </ul>
            </Panel>
          )}
          <p className="text-xs text-subtle-foreground">
            {v.verification_status === "verified" && v.verified_at ? `Verified by PawMap PH on ${formatDate(v.verified_at)}. ` : "Not yet verified by PawMap PH. "}
            {v.source_name && <>Source: {v.source_url ? <a className="underline" href={v.source_url} target="_blank" rel="noreferrer">{v.source_name}</a> : v.source_name}{v.source_license ? ` (${v.source_license})` : ""}.</>}
          </p>
        </div>
      </div>
    </div>
  );
}
