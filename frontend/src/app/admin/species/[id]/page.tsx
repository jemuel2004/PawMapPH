import type { Metadata } from "next";
import Link from "next/link";
import { notFound } from "next/navigation";
import { AnimalPhoto } from "@/components/shared/animal-photo";
import { IucnBadge } from "@/components/shared/status";
import { buttonClass } from "@/components/ui/button";
import { DescriptionList, PageHeader, Panel, TextLink } from "@/components/ui/layout-bits";
import { requirePermission } from "@/services/auth";
import { can } from "@pawmap/shared/permissions";
import { formatDate, formatDateTime, formatNumber } from "@pawmap/shared/format";
import { RefreshInfoButton, SpeciesForm, type SpeciesValues } from "./species-form";
import { api } from "@/services/api-client";

type AdminSpecies = {
  s: SpeciesValues & {
    slug: string; scientific_name: string; rank: string; kingdom: string | null; phylum: string | null; class_name: string | null;
    order_name: string | null; family: string | null; genus: string | null; gbif_key: string | null; observation_count: number;
    first_observed: string | null; last_observed: string | null; enriched_at: Date | null; updated_at: Date;
  };
  categories: { id: number; name: string }[];
};

export const metadata: Metadata = { title: "Species" };

export default async function AdminSpeciesPage({ params }: { params: Promise<{ id: string }> }) {
  const user = await requirePermission("species.view");
  const canEdit = can(user, "species.edit");
  const { id } = await params;
  if (!/^\d+$/.test(id)) notFound();
  const { s, categories } = await api<AdminSpecies>(`/api/admin/species/${id}`);

  return (
    <div className="animate-fade-in">
      <PageHeader
        breadcrumbs={[{ label: "Species", href: "/admin/species" }, { label: s.common_name ?? s.scientific_name }]}
        title={s.common_name ?? s.scientific_name}
        meta={<><i className="text-sm text-muted-foreground">{s.scientific_name}</i><IucnBadge value={s.iucn_status} short /></>}
        actions={
          <>
            {canEdit && <RefreshInfoButton id={s.id} />}
            <Link href={`/animals/${s.slug}`} className={buttonClass("secondary", "md")}>Public page</Link>
          </>
        }
      />
      <div className="grid gap-6 xl:grid-cols-[1.6fr_1fr]">
        {canEdit ? (
          <Panel><SpeciesForm s={s} categories={categories} /></Panel>
        ) : (
          <Panel title="Species information" className="self-start">
            <DescriptionList items={[
              { label: "Common name", value: s.common_name },
              { label: "Local names", value: s.local_names },
              { label: "Category", value: categories.find((c) => c.id === s.category_id)?.name },
              { label: "Endemic to the Philippines", value: s.is_endemic === null ? "Unknown" : s.is_endemic ? "Yes" : "No" },
              { label: "Exact locations", value: s.is_sensitive ? "Hidden from the public" : "Public" },
              { label: "Description", value: s.description, wide: true },
              { label: "Habitat", value: s.habitat, wide: true },
            ]} />
          </Panel>
        )}
        <div className="space-y-6">
          <Panel bodyClassName="p-0">
            <AnimalPhoto src={s.image_url} alt={s.common_name ?? s.scientific_name} className="aspect-[4/3] w-full rounded-t-lg" />
            <p className="px-4 py-2 text-xs text-muted-foreground">{s.image_credit ? `Photo: ${s.image_credit}${s.image_license ? `, ${s.image_license}` : ""}` : "No photo credit"}</p>
          </Panel>
          <Panel title="Taxonomy">
            <DescriptionList columns={1} items={[
              { label: "Rank", value: s.rank.toLowerCase() },
              { label: "Kingdom / phylum", value: [s.kingdom, s.phylum].filter(Boolean).join(" / ") },
              { label: "Class / order", value: [s.class_name, s.order_name].filter(Boolean).join(" / ") },
              { label: "Family / genus", value: [s.family, s.genus].filter(Boolean).join(" / ") },
              { label: "GBIF taxon", value: s.gbif_key ? <a className="text-primary hover:underline" href={`https://www.gbif.org/species/${s.gbif_key}`} target="_blank" rel="noreferrer">{s.gbif_key}</a> : null },
            ]} />
          </Panel>
          <Panel title="Records">
            <DescriptionList columns={1} items={[
              { label: "Records", value: <TextLink href={can(user, "records.view") && `/admin/records?species=${s.id}`}>{formatNumber(s.observation_count)}</TextLink> },
              { label: "First and latest", value: s.first_observed ? `${formatDate(s.first_observed)} – ${formatDate(s.last_observed)}` : null },
              { label: "Looked up online", value: s.enriched_at ? formatDateTime(s.enriched_at) : "Not yet" },
              { label: "Last edited", value: formatDateTime(s.updated_at) },
            ]} />
          </Panel>
        </div>
      </div>
    </div>
  );
}
