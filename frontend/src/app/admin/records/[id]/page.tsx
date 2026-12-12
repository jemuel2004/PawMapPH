import type { Metadata } from "next";
import Link from "next/link";
import { notFound } from "next/navigation";
import { ExternalLink } from "lucide-react";
import { IucnBadge, RecordVerificationBadge } from "@/components/shared/status";
import { Badge } from "@/components/ui/badge";
import { DescriptionList, PageHeader, Panel, TextLink } from "@/components/ui/layout-bits";
import { requirePermission } from "@/services/auth";
import { can } from "@pawmap/shared/permissions";
import { BASIS_OF_RECORD_LABELS } from "@pawmap/shared/constants";
import { formatDate, formatDateTime, formatNumber } from "@pawmap/shared/format";
import { RecordForm } from "../record-form";
import { DeleteRecordButton, VerifyPanel } from "./verify-panel";
import { api } from "@/services/api-client";

type AdminRecord = {
  r: {
    id: string; species_id: number | null; scientific_name: string; common_name: string | null; species_common: string | null;
    species_slug: string | null; iucn_status: string | null; category_id: number | null; observed_on: string | null; latitude: number;
    longitude: number; coordinate_uncertainty_m: number | null; individual_count: number | null; basis_of_record: string | null;
    locality: string | null; recorded_by: string | null; notes: string | null; verification_status: string; verification_note: string | null;
    verifier: string | null; verified_at: Date | null; is_sensitive: boolean; source_name: string; source_id: number;
    source_record_id: string | null; source_url: string | null; original_url: string | null; license: string | null;
    dataset_name: string | null; import_job_id: number | null; created_at: Date; updated_at: Date; area: string | null;
  };
  /** False when the species is sensitive and this person may not see its exact location. */
  editable: boolean;
  categories: { id: number; name: string }[];
  dupes: { n: number }[];
};

export const metadata: Metadata = { title: "Animal record" };

export default async function RecordPage({ params }: { params: Promise<{ id: string }> }) {
  const user = await requirePermission("records.view");
  const { id } = await params;
  if (!/^\d+$/.test(id)) notFound();
  const { r, editable, categories, dupes } = await api<AdminRecord>(`/api/admin/records/${id}`);
  const name = r.species_common ?? r.common_name ?? r.scientific_name;
  const canEdit = can(user, "records.edit");

  return (
    <div className="animate-fade-in">
      <PageHeader
        breadcrumbs={[{ label: "Animal records", href: "/admin/records" }, { label: `#${r.id}` }]}
        title={name}
        meta={
          <>
            <span className="text-sm italic text-muted-foreground">{r.scientific_name}</span>
            <RecordVerificationBadge value={r.verification_status} />
            <IucnBadge value={r.iucn_status} short />
            {r.is_sensitive && <Badge tone="warning">Sensitive location</Badge>}
            {dupes[0].n > 0 && <Link href={`/admin/duplicates?record=${r.id}`}><Badge tone="serious">Possible duplicate</Badge></Link>}
          </>
        }
        actions={can(user, "records.delete") && <DeleteRecordButton id={r.id} />}
      />
      <div className="grid gap-6 xl:grid-cols-[1.5fr_1fr]">
        {canEdit && editable ? (
          <Panel title="Edit record">
            <RecordForm
              categories={categories}
              values={{
                id: r.id, speciesId: r.species_id, speciesLabel: r.species_common ? `${r.species_common} (${r.scientific_name})` : r.scientific_name,
                scientificName: r.scientific_name, commonName: r.common_name, categoryId: r.category_id, observedOn: r.observed_on,
                latitude: r.latitude, longitude: r.longitude, locality: r.locality, individualCount: r.individual_count,
                basisOfRecord: r.basis_of_record, recordedBy: r.recorded_by, notes: r.notes,
              }}
            />
          </Panel>
        ) : (
          <Panel title="Record" description={canEdit ? "This is a sensitive species. Only people who can see its exact location can change it." : undefined} className="self-start">
            <DescriptionList items={[
              { label: "Species", value: r.species_common ? `${r.species_common} (${r.scientific_name})` : r.scientific_name },
              { label: "Category", value: categories.find((c) => c.id === r.category_id)?.name },
              { label: "Date observed", value: r.observed_on ? formatDate(r.observed_on) : null },
              { label: "Individuals", value: r.individual_count },
              { label: "Record type", value: r.basis_of_record ? BASIS_OF_RECORD_LABELS[r.basis_of_record] : null },
              { label: "Recorded by", value: r.recorded_by },
              ...(editable ? [{ label: "Locality", value: r.locality, wide: true }, { label: "Notes", value: r.notes, wide: true }] : []),
            ]} />
          </Panel>
        )}
        <div className="space-y-6">
          {can(user, "records.approve") ? (
            <Panel title="Verification" description={r.verified_at ? `Last set ${formatDateTime(r.verified_at)}${r.verifier ? ` by ${r.verifier}` : ""}` : "Not reviewed yet"}>
              <VerifyPanel id={r.id} current={r.verification_status} note={r.verification_note} />
            </Panel>
          ) : (
            r.verification_note && <Panel title="Verification note"><p className="text-sm">{r.verification_note}</p></Panel>
          )}
          <Panel title="Source and license">
            <DescriptionList
              columns={1}
              items={[
                { label: "Data source", value: r.source_name },
                { label: "Dataset", value: r.dataset_name },
                { label: "Source record ID", value: r.source_record_id },
                { label: "License", value: r.license },
                { label: "Import", value: r.import_job_id ? <TextLink href={can(user, "datasets.view") && `/admin/datasets/imports/${r.import_job_id}`}>Import #{r.import_job_id}</TextLink> : "Entered manually" },
                {
                  label: "Links",
                  value: (r.source_url || r.original_url) ? (
                    <span className="flex flex-col gap-1">
                      {r.source_url && <a className="inline-flex items-center gap-1 text-primary hover:underline" href={r.source_url} target="_blank" rel="noreferrer">Source record <ExternalLink className="size-3.5" /></a>}
                      {r.original_url && <a className="inline-flex items-center gap-1 text-primary hover:underline" href={r.original_url} target="_blank" rel="noreferrer">Original observation <ExternalLink className="size-3.5" /></a>}
                    </span>
                  ) : null,
                },
              ]}
            />
          </Panel>
          <Panel title="Place">
            <DescriptionList
              columns={1}
              items={[
                { label: "Administrative area", value: r.area || "Outside mapped boundaries (offshore)" },
                { label: editable ? "Coordinates" : "Approximate coordinates", value: `${r.latitude.toFixed(editable ? 5 : 2)}, ${r.longitude.toFixed(editable ? 5 : 2)}` },
                { label: "Coordinate uncertainty", value: r.coordinate_uncertainty_m ? `${formatNumber(Math.round(r.coordinate_uncertainty_m))} m` : null },
                { label: "Added", value: formatDateTime(r.created_at) },
                { label: "Last changed", value: formatDateTime(r.updated_at) },
              ]}
            />
            {r.species_slug && <Link href={`/animals/${r.species_slug}`} className="mt-3 inline-block text-sm text-primary hover:underline">Public species page</Link>}
          </Panel>
        </div>
      </div>
    </div>
  );
}
