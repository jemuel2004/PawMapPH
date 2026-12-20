import type { Metadata } from "next";
import Link from "next/link";
import { Heart, Plus } from "lucide-react";
import { AnimalPhoto } from "@/components/shared/animal-photo";
import { FilterTabs, ListProvider, PendingRegion } from "@/components/data/list-controls";
import { VerificationNotice } from "@/components/shelter/verification-notice";
import { AnimalStatusBadge, ListingStatusBadge } from "@/components/shared/status";
import { buttonClass } from "@/components/ui/button";
import { EmptyState, PageHeader } from "@/components/ui/layout-bits";
import { requireShelterManager } from "@/services/auth";
import { can } from "@pawmap/shared/permissions";
import { SHELTER_ANIMAL_TYPES } from "@pawmap/shared/constants";
import { formatPeso, formatRelative } from "@pawmap/shared/format";
import { getParam, type SearchParams } from "@pawmap/shared/list-params";
import { labelOf } from "@/utils";
import { ListingMenu } from "./listing-controls";
import { api, qs } from "@/services/api-client";
import { type ManagedShelter } from "@pawmap/shared/types";

type Listings = {
  shelter: ManagedShelter;
  rows: { id: number; headline: string; status: string; adoption_fee: string; published_at: Date | null; updated_at: Date; animal_id: number; name: string; animal_type: string; animal_status: string; photo: string | null; open_apps: number; total_apps: number }[];
  counts: { status: string; n: number }[];
};

export const metadata: Metadata = { title: "Adoption listings" };

const TABS = ["published", "draft", "paused", "closed"] as const;

export default async function ListingsPage({ searchParams }: { searchParams: Promise<SearchParams> }) {
  const user = await requireShelterManager("shelter_listings.view");
  const canCreate = can(user, "shelter_listings.create");
  const canEdit = can(user, "shelter_listings.edit");
  const tab = getParam(await searchParams, "status");
  const status = TABS.find((t) => t === tab) ?? null;
  const { shelter, rows, counts } = await api<Listings>(`/api/shelter/listings${qs({ status: tab })}`);
  const n = (s: string) => counts.find((c) => c.status === s)?.n ?? 0;
  const verified = shelter.verification_status === "verified";

  return (
    <div className="animate-fade-in">
      <PageHeader
        title="Adoption listings"
        description="What families see on the adoption page. Publishing makes an animal available; pausing stops new applications."
        actions={canCreate && <Link href="/shelter/listings/new" className={buttonClass("primary", "md")}><Plus /> New listing</Link>}
      />
      <VerificationNotice shelter={shelter} />
      <ListProvider>
        <FilterTabs
          name="status"
          className="mb-4"
          options={[
            { value: "", label: "Open", count: n("published") + n("draft") + n("paused") },
            { value: "published", label: "Published", count: n("published") },
            { value: "draft", label: "Drafts", count: n("draft") },
            { value: "paused", label: "Paused", count: n("paused") },
            { value: "closed", label: "Closed", count: n("closed") },
          ]}
        />
        <PendingRegion>
          {rows.length === 0 ? (
            <div className="rounded-xl border border-border bg-surface">
              <EmptyState
                icon={<Heart />}
                title={status ? "No listings with this status" : "No open listings"}
                description={canCreate ? "List an animal from its record, or start a new listing here." : undefined}
                action={canCreate && <Link href="/shelter/listings/new" className={buttonClass("secondary", "sm")}><Plus /> New listing</Link>}
              />
            </div>
          ) : (
            <ul className="grid gap-4 md:grid-cols-2 2xl:grid-cols-3">
              {rows.map((l) => (
                <li key={l.id} className="flex gap-4 rounded-xl border border-border bg-surface p-4">
                  <Link href={`/shelter/listings/${l.id}`} className="shrink-0" tabIndex={-1} aria-hidden>
                    <AnimalPhoto photoId={l.photo} type={l.animal_type} alt={l.name} className="size-24 rounded-md" />
                  </Link>
                  <div className="min-w-0 flex-1">
                    <div className="flex items-start justify-between gap-2">
                      <div className="min-w-0">
                        <Link href={`/shelter/listings/${l.id}`} className="font-medium hover:underline">{l.name}</Link>
                        <p className="line-clamp-2 text-sm text-muted-foreground">{l.headline}</p>
                      </div>
                      {canEdit && <ListingMenu id={l.id} name={l.name} status={l.status} publicVisible={verified} inList />}
                    </div>
                    <div className="mt-2 flex flex-wrap items-center gap-1.5">
                      <ListingStatusBadge value={l.status} />
                      {l.animal_status === "reserved" && <AnimalStatusBadge value="reserved" />}
                    </div>
                    <p className="mt-2 text-xs text-muted-foreground">
                      {labelOf(SHELTER_ANIMAL_TYPES, l.animal_type)} · {Number(l.adoption_fee) > 0 ? formatPeso(Number(l.adoption_fee)) : "No fee"} ·{" "}
                      {l.open_apps > 0 && can(user, "shelter_applications.view") ? <Link href={`/shelter/applications?listing=${l.id}`} className="font-medium text-primary hover:underline">{l.open_apps} open application{l.open_apps === 1 ? "" : "s"}</Link> : `${l.total_apps} application${l.total_apps === 1 ? "" : "s"}`}
                    </p>
                    <p className="mt-0.5 text-xs text-subtle-foreground">{l.published_at ? `Published ${formatRelative(l.published_at)}` : `Updated ${formatRelative(l.updated_at)}`}</p>
                  </div>
                </li>
              ))}
            </ul>
          )}
        </PendingRegion>
      </ListProvider>
    </div>
  );
}
