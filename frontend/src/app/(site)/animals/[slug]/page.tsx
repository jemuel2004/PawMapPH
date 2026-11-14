import type { Metadata } from "next";
import Link from "next/link";
import { ChevronRight, Flag, MapPinned, ShieldAlert } from "lucide-react";
import { AnimalPhoto } from "@/components/shared/animal-photo";
import { BarList, ColumnChart } from "@/components/charts/charts";
import { LazyPreviewMap } from "@/components/map/lazy";
import { IucnBadge } from "@/components/shared/status";
import { Badge } from "@/components/ui/badge";
import { buttonClass } from "@/components/ui/button";
import { Panel, Stat, StatStrip } from "@/components/ui/layout-bits";
import { getCurrentUser } from "@/services/auth";
import { IUCN_LABELS } from "@pawmap/shared/constants";
import { formatDate } from "@pawmap/shared/format";
import { labelOf } from "@/utils";
import { api } from "@/services/api-client";
import { cache } from "react";
import { Reveal } from "@/components/shared/reveal";
import { DetailTop } from "@/components/shared/share-button";

type SpeciesPageData = { species: Species; byYear: { label: string; value: number }[]; byProvince: { label: string; value: number }[]; provinces: number };

type Species = {
  id: number; slug: string; scientific_name: string; common_name: string | null; local_names: string | null; rank: string;
  kingdom: string | null; phylum: string | null; class_name: string | null; order_name: string | null; family: string | null;
  genus: string | null; iucn_status: string | null; is_endemic: boolean | null; is_sensitive: boolean; description: string | null;
  habitat: string | null; description_source: string | null; description_license: string | null; image_url: string | null;
  image_credit: string | null; image_license: string | null; image_source: string | null; observation_count: number;
  first_observed: string | null; last_observed: string | null; category: string | null; gbif_key: string | null;
};

/** The species page's data (once per request; also used for the page title). */
const load = cache((slug: string) => api<SpeciesPageData>(`/api/species/by-slug/${encodeURIComponent(slug)}`));

export async function generateMetadata({ params }: { params: Promise<{ slug: string }> }): Promise<Metadata> {
  const { species: s } = await load((await params).slug);
  if (!s) return { title: "Animal" };
  const title = s.common_name ?? s.scientific_name;
  const description = s.description?.slice(0, 160);
  return { title, description, openGraph: { title, description, images: s.image_url ? [s.image_url] : undefined } };
}

export default async function SpeciesPage({ params }: { params: Promise<{ slug: string }> }) {
  const { species: s, byYear, byProvince, provinces } = await load((await params).slug);
  const user = await getCurrentUser();
  const name = s.common_name ?? s.scientific_name;
  const taxonomy = [s.kingdom, s.phylum, s.class_name, s.order_name, s.family, s.genus].filter(Boolean) as string[];
  const years = byYear.length > 25 ? byYear.slice(-25) : byYear;

  return (
    <div className="mx-auto max-w-6xl px-4 py-8 sm:px-6">
      <DetailTop href="/animals" label="Animal directory" share={name} shareText={`${name} (${s.scientific_name}) in the Philippines`} />
      <div className="rise mt-4 grid gap-8 md:grid-cols-[minmax(0,1fr)_minmax(0,1.2fr)]">
        <figure>
          <AnimalPhoto src={s.image_url} alt={name} sizes="lg" className="aspect-[4/3] w-full rounded-2xl border border-border shadow-xs" />
          {s.image_url && (s.image_credit || s.image_license) && (
            <figcaption className="mt-1.5 text-xs text-subtle-foreground">
              Photo: {s.image_credit ?? "Unknown"}{s.image_license ? `, ${s.image_license}` : ""}
              {s.image_source && <> · <a href={s.image_source} target="_blank" rel="noreferrer" className="underline">source</a></>}
            </figcaption>
          )}
        </figure>
        <div>
          {taxonomy.length > 0 && (
            <nav aria-label="Taxonomy" className="mb-2 flex flex-wrap items-center gap-1 text-xs text-muted-foreground">
              {taxonomy.map((t, i) => (
                <span key={t} className="flex items-center gap-1">
                  {i > 0 && <ChevronRight className="size-3" aria-hidden />}
                  {i >= taxonomy.length - 2 ? <i>{t}</i> : t}
                </span>
              ))}
            </nav>
          )}
          <h1 className="text-3xl font-bold sm:text-4xl">{name}</h1>
          <p className="mt-1 text-lg italic text-muted-foreground">
            {s.rank !== "SPECIES" && s.rank !== "SUBSPECIES" && <span className="not-italic">{s.rank.charAt(0) + s.rank.slice(1).toLowerCase()} </span>}
            {s.scientific_name}
          </p>
          {s.local_names && <p className="mt-1 text-sm">Also known as {s.local_names}</p>}
          <div className="mt-3 flex flex-wrap gap-1.5">
            {s.iucn_status && <IucnBadge value={s.iucn_status} />}
            {s.category && <Badge>{s.category}</Badge>}
            {s.is_endemic && <Badge tone="primary">Endemic to the Philippines</Badge>}
          </div>
          {s.is_sensitive && !user?.canViewSensitive && (
            <p className="mt-4 flex gap-2 rounded-md bg-warning-soft px-3 py-2 text-sm text-warning-foreground">
              <ShieldAlert className="mt-0.5 size-4 shrink-0" aria-hidden />
              Exact locations of this {s.iucn_status ? labelOf(IUCN_LABELS, s.iucn_status).toLowerCase() : "protected"} animal are hidden to discourage poaching. The map shows generalized areas.
            </p>
          )}
          {s.description ? (
            <div className="mt-5">
              <p className="leading-relaxed">{s.description}</p>
              {s.description_source && (
                <p className="mt-2 text-xs text-subtle-foreground">
                  From <a href={s.description_source} target="_blank" rel="noreferrer" className="underline">Wikipedia</a>{s.description_license ? `, ${s.description_license}` : ""}.
                </p>
              )}
            </div>
          ) : (
            <p className="mt-5 text-sm text-muted-foreground">No description yet. Know this animal? Suggest one below.</p>
          )}
          {s.habitat && <p className="mt-3 text-sm"><span className="font-medium">Habitat:</span> {s.habitat}</p>}
          <div className="mt-5 flex flex-wrap gap-2">
            <Link href={`/map?species=${s.id}`} className={buttonClass("primary", "md")}><MapPinned /> See on the map</Link>
            <Link href={`/feedback?target=species&id=${s.id}&label=${encodeURIComponent(name)}`} className={buttonClass("ghost", "md", "text-muted-foreground")}><Flag /> Suggest a correction</Link>
          </div>
        </div>
      </div>

      <StatStrip className="mt-10" columns={4}>
        <Stat label="Records" value={s.observation_count.toLocaleString()} />
        <Stat label="Provinces" value={provinces.toLocaleString()} />
        <Stat label="First recorded" value={s.first_observed ? formatDate(s.first_observed) : "—"} />
        <Stat label="Most recent" value={s.last_observed ? formatDate(s.last_observed) : "—"} />
      </StatStrip>

      <Reveal className="mt-6 grid gap-6 lg:grid-cols-2">
        <Panel title="Where it has been recorded" bodyClassName="p-0">
          <LazyPreviewMap className="h-[340px] rounded-b-lg" query={`species=${s.id}`} href={`/map?species=${s.id}`} />
        </Panel>
        <BarList title="Provinces with the most records" data={byProvince} valueLabel="Records" empty="No records placed in a province yet" />
      </Reveal>
      <ColumnChart
        className="mt-6"
        title="Records by year"
        description={byYear.length > 25 ? "Last 25 years with records" : "Year the animal was observed or collected"}
        data={years.map((y) => ({ label: y.label, value: y.value }))}
        series={[{ key: "value", label: "Records" }]}
        height={220}
      />
      <p className="mt-6 text-xs text-subtle-foreground">
        Counts include sightings, museum specimens and survey samples from GBIF datasets, not confirmed population numbers.
        {s.gbif_key && <> <a href={`https://www.gbif.org/species/${s.gbif_key}`} target="_blank" rel="noreferrer" className="underline">View on GBIF</a>.</>}
      </p>
    </div>
  );
}
