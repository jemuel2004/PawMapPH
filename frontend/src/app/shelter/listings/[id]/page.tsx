import type { Metadata } from "next";
import Link from "next/link";
import { notFound } from "next/navigation";
import { AnimalPhoto } from "@/components/shared/animal-photo";
import { ApplicationStatusBadge, ListingStatusBadge } from "@/components/shared/status";
import { PageHeader, Panel } from "@/components/ui/layout-bits";
import { requireShelterManager } from "@/services/auth";
import { formatDateTime, formatRelative } from "@pawmap/shared/format";
import { ListingMenu } from "../listing-controls";
import { ListingForm, type ListingValues } from "../listing-form";
import { api } from "@/services/api-client";
import { type ManagedShelter } from "@pawmap/shared/types";

type ListingPage = {
  l: (ListingValues & { name: string; animal_type: string; photo: string | null; published_at: Date | null; closed_at: Date | null });
  shelter: ManagedShelter;
  applications: { id: number; reference_code: string; status: string; applicant: string; created_at: Date }[];
};

export const metadata: Metadata = { title: "Adoption listing" };

export default async function EditListing({ params }: { params: Promise<{ id: string }> }) {
  await requireShelterManager();
  const { id } = await params;
  if (!/^\d+$/.test(id)) notFound();
  const { l, shelter, applications } = await api<ListingPage>(`/api/shelter/listings/${id}`);

  return (
    <div className="animate-fade-in">
      <PageHeader
        breadcrumbs={[{ label: "Adoption listings", href: "/shelter/listings" }, { label: l.name }]}
        title={<span className="flex items-center gap-3"><AnimalPhoto photoId={l.photo} type={l.animal_type} alt={l.name} className="size-12 rounded-lg" sizes="sm" />{l.name}</span>}
        meta={<ListingStatusBadge value={l.status} />}
        actions={<ListingMenu id={l.id} name={l.name} status={l.status} publicVisible={shelter.verification_status === "verified"} />}
      />
      <div className="grid gap-6 xl:grid-cols-[1.6fr_1fr]">
        <Panel title="Listing">
          {l.status === "closed" ? (
            <div className="space-y-3 text-sm">
              <p className="font-medium">{l.headline}</p>
              <p className="whitespace-pre-line text-muted-foreground">{l.story}</p>
              <p className="text-xs text-subtle-foreground">Closed {l.closed_at ? formatDateTime(l.closed_at) : ""}. Closed listings can&apos;t be edited; create a new one if {l.name} is available again.</p>
            </div>
          ) : (
            <ListingForm listing={l} animals={[]} />
          )}
        </Panel>
        <div className="space-y-6">
          <Panel title="Applications" bodyClassName="p-0">
            {applications.length === 0 ? <p className="px-5 py-4 text-sm text-muted-foreground">No applications yet.</p> : (
              <ul className="divide-y divide-border">
                {applications.map((a) => (
                  <li key={a.id}>
                    <Link href={`/shelter/applications/${a.id}`} className="flex items-center justify-between gap-3 px-5 py-3 text-sm hover:bg-surface-muted">
                      <span><span className="font-medium">{a.applicant}</span><span className="block text-xs text-subtle-foreground">{a.reference_code} · {formatRelative(a.created_at)}</span></span>
                      <ApplicationStatusBadge value={a.status} />
                    </Link>
                  </li>
                ))}
              </ul>
            )}
          </Panel>
          <Panel title="Details">
            <p className="text-sm text-muted-foreground">
              Health, behavior and photos come from <Link href={`/shelter/animals/${l.animal_id}`} className="text-primary hover:underline">{l.name}&apos;s record</Link>.
            </p>
            {l.published_at && <p className="mt-2 text-xs text-subtle-foreground">First published {formatDateTime(l.published_at)}</p>}
          </Panel>
        </div>
      </div>
    </div>
  );
}
