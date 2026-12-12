import type { Metadata } from "next";
import Link from "next/link";
import { notFound } from "next/navigation";
import { Check, Minus, X } from "lucide-react";
import type { ReactNode } from "react";
import { AnimalPhoto } from "@/components/shared/animal-photo";
import { ApplicationStatusBadge, VerificationBadge } from "@/components/shared/status";
import { buttonClass } from "@/components/ui/button";
import { DescriptionList, Panel } from "@/components/ui/layout-bits";
import { getCurrentUser } from "@/services/auth";
import { offers } from "@pawmap/shared/permissions";
import { AGE_GROUP_LABELS, ORG_TYPE_LABELS, PET_TYPES, SEX_LABELS, SIZE_LABELS } from "@pawmap/shared/constants";
import { formatDate, formatPeso } from "@pawmap/shared/format";
import { labelOf, telHref } from "@/utils";
import { api } from "@/services/api-client";
import { cache } from "react";
import { type ListingDetail } from "@pawmap/shared/types";
import { DetailTop } from "@/components/shared/share-button";

type ListingPageData = { listing: ListingDetail; existing: { id: number; status: string; reference_code: string } | null };

/** The listing and the viewer's application (once per request; also used for the page title). */
const load = cache((id: number) => api<ListingPageData>(`/api/adoption/listings/${id}`));

export async function generateMetadata({ params }: { params: Promise<{ id: string }> }): Promise<Metadata> {
  const { id } = await params;
  const l = /^\d+$/.test(id) ? (await load(Number(id))).listing : null;
  if (!l) return { title: "Adopt" };
  // The photo travels with the link when the listing is shared.
  return {
    title: `Adopt ${l.name}`,
    description: l.headline,
    openGraph: { title: `Adopt ${l.name}`, description: l.headline ?? undefined, images: l.photos[0] ? [`/api/files/${l.photos[0]}`] : undefined },
  };
}

function Trait({ label, value }: { label: string; value: boolean | null }) {
  const icon: ReactNode =
    value === null ? <Minus className="size-4 text-subtle-foreground" /> : value ? <Check className="size-4 text-success" /> : <X className="size-4 text-danger" />;
  return (
    <li className="flex items-center gap-2 text-sm">
      {icon}
      <span>{label}</span>
      <span className="sr-only">{value === null ? "unknown" : value ? "yes" : "no"}</span>
    </li>
  );
}

export default async function ListingPage({ params }: { params: Promise<{ id: string }> }) {
  const { id } = await params;
  if (!/^\d+$/.test(id)) notFound();
  const [{ listing: l, existing }, user] = await Promise.all([load(Number(id)), getCurrentUser()]);
  const open = l.status === "published" && ["available", "reserved"].includes(l.animal_status);
  const canApply = open && (!existing || ["withdrawn", "rejected"].includes(existing.status));

  return (
    <div className="mx-auto max-w-6xl px-4 py-8 sm:px-6">
      <DetailTop href="/adopt" label="All animals" share={`Adopt ${l.name}`} shareText={l.headline ?? undefined} />
      <div className="mt-4 grid gap-8 lg:grid-cols-[1.25fr_1fr]">
        <div className="space-y-3">
          <AnimalPhoto photoId={l.photos[0]} type={l.animal_type} alt={l.name} sizes="lg" className="aspect-[4/3] w-full rounded-2xl border border-border shadow-xs" />
          {l.photos.length > 1 && (
            <div className="grid grid-cols-4 gap-2">
              {l.photos.slice(1, 5).map((p) => (
                <a key={p} href={`/api/files/${p}`} target="_blank" rel="noreferrer">
                  <AnimalPhoto photoId={p} alt={`${l.name}`} className="aspect-square w-full rounded-xl border border-border transition-opacity duration-150 hover:opacity-85" />
                </a>
              ))}
            </div>
          )}
        </div>

        <div>
          <h1 className="text-3xl font-bold sm:text-4xl">{l.name}</h1>
          <p className="mt-2 text-lg text-muted-foreground">{l.headline}</p>
          <p className="mt-3 text-sm">
            {[l.breed ?? labelOf(PET_TYPES, l.animal_type), labelOf(SEX_LABELS, l.sex), labelOf(AGE_GROUP_LABELS, l.age_group), l.size && labelOf(SIZE_LABELS, l.size)].filter(Boolean).join(" · ")}
          </p>

          <div className="mt-5 rounded-xl border border-border bg-surface p-4">
            <div className="flex items-baseline justify-between">
              <span className="text-sm text-muted-foreground">Adoption fee</span>
              <span className="font-display text-2xl font-semibold">{formatPeso(l.adoption_fee)}</span>
            </div>
            {!open ? (
              <p className="mt-3 text-sm text-muted-foreground">{l.animal_status === "adopted" ? `${l.name} has found a home.` : "Applications are closed for now."}</p>
            ) : existing && !canApply ? (
              <div className="mt-3 flex items-center justify-between gap-2 text-sm">
                <span>Your application {existing.reference_code}</span>
                <ApplicationStatusBadge value={existing.status} />
              </div>
            ) : !offers(user, "adopting.create") ? (
              <p className="mt-3 text-sm text-muted-foreground">{user?.role === "client" ? "Your account can't send adoption applications." : "Adoption applications are made from a client account."}</p>
            ) : (
              <Link href={user ? `/adopt/${l.id}/apply` : `/login?next=/adopt/${l.id}/apply`} className={buttonClass("primary", "lg", "mt-4 w-full")}>
                Apply to adopt {l.name}
              </Link>
            )}
            {l.animal_status === "reserved" && open && (
              <p className="mt-2 text-xs text-muted-foreground">{l.name} has an approved applicant. You can still apply as a backup.</p>
            )}
          </div>

          <div className="mt-5 grid grid-cols-2 gap-5">
            <div>
              <h2 className="mb-2 text-sm font-semibold">Health</h2>
              <ul className="space-y-1.5">
                <Trait label="Vaccinated" value={l.vaccinated} />
                <Trait label="Spayed or neutered" value={l.neutered} />
                <Trait label="Dewormed" value={l.dewormed} />
              </ul>
            </div>
            <div>
              <h2 className="mb-2 text-sm font-semibold">Gets along with</h2>
              <ul className="space-y-1.5">
                <Trait label="Children" value={l.good_with_kids} />
                <Trait label="Dogs" value={l.good_with_dogs} />
                <Trait label="Cats" value={l.good_with_cats} />
              </ul>
            </div>
          </div>
        </div>
      </div>

      <div className="mt-10 grid gap-6 lg:grid-cols-[1.25fr_1fr]">
        <div className="space-y-6">
          <Panel title={`About ${l.name}`}>
            <p className="whitespace-pre-line leading-relaxed">{l.story}</p>
            {l.temperament && <p className="mt-3 text-sm text-muted-foreground">Personality: {l.temperament}</p>}
            <DescriptionList
              className="mt-4 border-t border-border pt-4"
              columns={3}
              items={[
                { label: "Color", value: l.color },
                { label: "Weight", value: l.weight_kg ? `${Number(l.weight_kg)} kg` : null },
                { label: "In the shelter since", value: formatDate(l.intake_date) },
              ]}
            />
          </Panel>
          {l.requirements && (
            <Panel title="Adoption requirements">
              <p className="whitespace-pre-line text-sm">{l.requirements}</p>
            </Panel>
          )}
        </div>
        <Panel title="Listed by">
          <Link href={`/services/shelters/${l.shelter_slug}`} className="font-semibold hover:underline">{l.shelter_name}</Link>
          <p className="text-sm text-muted-foreground">{labelOf(ORG_TYPE_LABELS, l.shelter_type)} · {l.shelter_place}</p>
          <div className="mt-2"><VerificationBadge value={l.shelter_verified ? "verified" : "pending"} /></div>
          <dl className="mt-4 space-y-2 text-sm">
            {l.shelter_hours && <div><dt className="text-muted-foreground">Visiting hours</dt><dd>{l.shelter_hours}</dd></div>}
            {l.shelter_phone && <div><dt className="text-muted-foreground">Phone</dt><dd><a className="text-primary hover:underline" href={telHref(l.shelter_phone)}>{l.shelter_phone}</a></dd></div>}
            {l.shelter_email && <div><dt className="text-muted-foreground">Email</dt><dd><a className="text-primary hover:underline" href={`mailto:${l.shelter_email}`}>{l.shelter_email}</a></dd></div>}
          </dl>
        </Panel>
      </div>
    </div>
  );
}
