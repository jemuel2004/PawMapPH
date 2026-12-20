import type { Metadata } from "next";
import Link from "next/link";
import { notFound } from "next/navigation";
import { Phone } from "lucide-react";
import { AnimalPhoto } from "@/components/shared/animal-photo";
import { LazyPointMap } from "@/components/map/lazy";
import { LostFoundStatusBadge } from "@/components/shared/status";
import { Badge } from "@/components/ui/badge";
import { buttonClass } from "@/components/ui/button";
import { DescriptionList, Panel } from "@/components/ui/layout-bits";
import { getCurrentUser } from "@/services/auth";
import { can } from "@pawmap/shared/permissions";
import { LF_AGE_LABELS, LF_KIND_LABELS, LF_LOCATION_LABELS, PET_TYPES, SEX_LABELS, SIZE_LABELS } from "@pawmap/shared/constants";
import { formatDate, formatDistance, formatRelative } from "@pawmap/shared/format";
import { cn, labelOf, telHref } from "@/utils";
import { ContactForm, OwnerActions } from "./actions-client";
import { api } from "@/services/api-client";
import { cache } from "react";
import { type LostFoundRow, type MatchRow } from "@pawmap/shared/types";
import { DetailTop } from "@/components/shared/share-button";

type LostFoundPage = {
  report: LostFoundRow;
  isOwner: boolean;
  /** Sees hidden posts and matches, as people who look after lost and found do. */
  isModerator: boolean;
  matches: MatchRow[];
  responses: { id: number; message: string; contact_info: string; created_at: Date; sender: string }[];
  approx: number;
};

/** The post, matches and responses (once per request; also used for the page title). */
const load = cache((id: number) => api<LostFoundPage>(`/api/lost-found/${id}`));

export async function generateMetadata({ params }: { params: Promise<{ id: string }> }): Promise<Metadata> {
  const { id } = await params;
  const r = /^\d+$/.test(id) ? (await load(Number(id))).report : null;
  if (!r) return { title: "Lost and found" };
  const title = `${labelOf(LF_KIND_LABELS, r.kind)}: ${r.pet_name ?? labelOf(PET_TYPES, r.animal_type)}`;
  const description = `${r.kind === "lost" ? "Last seen" : "Found"} ${formatDate(r.event_date)}${r.city_name ? ` near ${r.city_name}` : ""}. ${[r.breed, r.color].filter(Boolean).join(", ")}`.trim();
  // The photo travels with the link when the post is shared.
  return { title, description, openGraph: { title, description, images: r.photos[0] ? [`/api/files/${r.photos[0]}`] : undefined } };
}

const yesNo = (v: boolean | null) => (v === null ? null : v ? "Yes" : "No");

export default async function LostFoundDetail({ params }: { params: Promise<{ id: string }> }) {
  const { id } = await params;
  if (!/^\d+$/.test(id)) notFound();
  const [{ report: r, isOwner, isModerator, matches, responses, approx }, user] = await Promise.all([load(Number(id)), getCurrentUser()]);
  const title = r.pet_name ?? `${labelOf(LF_KIND_LABELS, r.kind)} ${labelOf(PET_TYPES, r.animal_type).toLowerCase()}`;

  return (
    <div className="mx-auto max-w-6xl px-4 py-8 sm:px-6">
      <DetailTop
        href="/lost-found"
        label="Lost and found"
        share={r.status === "active" ? `${labelOf(LF_KIND_LABELS, r.kind)}: ${title}` : undefined}
        shareText={`${r.kind === "lost" ? "Have you seen this pet?" : "Is this your pet?"} ${[r.city_name, formatDate(r.event_date)].filter(Boolean).join(", ")}`}
      />
      <div className="mt-2 flex flex-wrap items-center gap-2">
        <h1 className="text-3xl font-bold sm:text-4xl">{title}</h1>
        <Badge tone={r.kind === "lost" ? "serious" : "info"}>{labelOf(LF_KIND_LABELS, r.kind)}</Badge>
        <LostFoundStatusBadge value={r.status} />
      </div>
      <p className="mt-1 text-sm text-muted-foreground">
        {r.kind === "lost" ? "Last seen" : "Found"} {formatDate(r.event_date)} near {[r.barangay_name && `Brgy. ${r.barangay_name}`, r.city_name].filter(Boolean).join(", ")} · {r.reference_code}
      </p>

      {r.status === "pending" && (
        <p className="mt-4 rounded-lg bg-warning-soft px-4 py-3 text-sm text-warning-foreground">
          This post is waiting for a quick check by a moderator before it becomes public.
        </p>
      )}
      {r.status === "rejected" && r.status_reason && (
        <p className="mt-4 rounded-lg bg-danger-soft px-4 py-3 text-sm text-danger-foreground">Not published: {r.status_reason}</p>
      )}

      <div className="mt-6 grid gap-6 lg:grid-cols-[1.4fr_1fr]">
        <div className="space-y-6">
          <div className="grid gap-2">
            <AnimalPhoto photoId={r.photos[0]} type={r.animal_type} alt={title} sizes="lg" className={cn("w-full rounded-2xl border border-border shadow-xs", r.photos.length ? "aspect-[4/3]" : "aspect-[5/2]")} />
            {r.photos.length > 1 && (
              <div className="grid grid-cols-4 gap-2">
                {r.photos.slice(1).map((p) => (
                  <a key={p} href={`/api/files/${p}`} target="_blank" rel="noreferrer">
                    <AnimalPhoto photoId={p} alt={`${title} photo`} className="aspect-square w-full rounded-xl border border-border transition-opacity duration-150 hover:opacity-85" />
                  </a>
                ))}
              </div>
            )}
          </div>
          <Panel title="Description">
            <DescriptionList
              items={[
                { label: "Animal", value: labelOf(PET_TYPES, r.animal_type) },
                { label: "Breed", value: r.breed },
                { label: "Color", value: r.color },
                { label: "Sex", value: labelOf(SEX_LABELS, r.sex) },
                { label: "Size", value: r.size ? labelOf(SIZE_LABELS, r.size) : null },
                { label: "Age", value: r.age_group ? labelOf(LF_AGE_LABELS, r.age_group) : null },
                { label: "Collar", value: yesNo(r.has_collar) },
                { label: "Microchipped", value: yesNo(r.microchipped) },
                { label: "Distinguishing marks", value: r.distinguishing_marks, wide: true },
                ...(r.kind === "found" ? [{ label: "Where the animal is now", value: r.current_location ? labelOf(LF_LOCATION_LABELS, r.current_location) : null }] : []),
                { label: "Notes", value: r.description, wide: true },
              ]}
            />
          </Panel>

          {(isOwner || isModerator) && (
            <Panel title="Possible matches" description={`${r.kind === "lost" ? "Found" : "Lost"} reports nearby that look similar`} bodyClassName="p-0">
              {matches.length === 0 ? (
                <p className="px-5 py-6 text-sm text-muted-foreground">No similar reports yet. We check again every time someone posts nearby.</p>
              ) : (
                <ul className="divide-y divide-border">
                  {matches.map((m) => (
                    <li key={m.id}>
                      <Link href={`/lost-found/${m.id}`} className="flex gap-3 px-5 py-3 hover:bg-surface-muted">
                        <AnimalPhoto photoId={m.photo} type={m.animal_type} alt="" sizes="sm" className="size-16 shrink-0 rounded-md" />
                        <div className="min-w-0 flex-1">
                          <div className="flex items-center justify-between gap-2">
                            <p className="truncate font-medium">{m.pet_name ?? `${labelOf(LF_KIND_LABELS, m.kind)} ${labelOf(PET_TYPES, m.animal_type).toLowerCase()}`}</p>
                            <span className="tabular shrink-0 text-xs text-muted-foreground">{Math.round(m.score * 100)}% match</span>
                          </div>
                          <p className="truncate text-sm text-muted-foreground">{[m.breed, m.color].filter(Boolean).join(" · ")} · {formatDate(m.event_date)}</p>
                          <div className="mt-1 flex flex-wrap gap-1">
                            {m.reasons.map((reason) => <Badge key={reason} tone="neutral">{reason}</Badge>)}
                          </div>
                        </div>
                      </Link>
                    </li>
                  ))}
                </ul>
              )}
            </Panel>
          )}
        </div>

        <div className="space-y-6">
          <Panel title="Approximate area" bodyClassName="p-0">
            <LazyPointMap lat={r.latitude} lng={r.longitude} approximateMeters={Math.max(approx, 300)} className="h-56 rounded-none" />
            <p className="px-5 py-3 text-sm text-muted-foreground">
              {[r.barangay_name && `Brgy. ${r.barangay_name}`, r.city_name, r.province_name].filter(Boolean).join(", ")}
              {r.landmark && <><br />Landmark: {r.landmark}</>}
            </p>
          </Panel>

          {isOwner ? (
            <Panel title="Your post">
              {["active", "pending"].includes(r.status) ? <OwnerActions id={r.id} kind={r.kind} /> : <p className="text-sm text-muted-foreground">This post is {r.status}.</p>}
              <h3 className="mt-5 text-sm font-semibold">Responses ({responses.length})</h3>
              {responses.length === 0 ? (
                <p className="mt-1 text-sm text-muted-foreground">No one has responded yet.</p>
              ) : (
                <ul className="mt-2 space-y-3">
                  {responses.map((c) => (
                    <li key={c.id} className="rounded-md border border-border p-3 text-sm">
                      <p className="font-medium">{c.sender}</p>
                      <p className="mt-1 whitespace-pre-line">{c.message}</p>
                      <p className="mt-2 text-xs text-muted-foreground">Contact: {c.contact_info} · {formatRelative(c.created_at)}</p>
                    </li>
                  ))}
                </ul>
              )}
            </Panel>
          ) : r.status === "active" ? (
            <Panel title={r.kind === "lost" ? "Seen this pet?" : "Is this your pet?"}>
              {!user ? (
                <div className="text-sm">
                  <p className="text-muted-foreground">Sign in to contact the person who posted.</p>
                  <Link href={`/login?next=/lost-found/${r.id}`} className={buttonClass("primary", "md", "mt-3 w-full")}>Sign in to respond</Link>
                </div>
              ) : !can(user, "posts.create") ? (
                <p className="text-sm text-muted-foreground">Your role doesn&apos;t include messaging people about lost and found pets.</p>
              ) : (
                <>
                  {r.show_phone && r.contact_phone && (
                    <a href={telHref(r.contact_phone)} className={buttonClass("secondary", "md", "mb-4 w-full")}>
                      <Phone /> Call {r.reporter_name.split(" ")[0]}: {r.contact_phone}
                    </a>
                  )}
                  <ContactForm id={r.id} kind={r.kind} defaultContact={[user.phone, user.email].filter(Boolean).join(" · ")} />
                </>
              )}
            </Panel>
          ) : null}
          {matches.length > 0 && isModerator && !isOwner && (
            <p className="text-xs text-muted-foreground">Closest match is {formatDistance(matches[0].distance_m)} away.</p>
          )}
        </div>
      </div>
    </div>
  );
}
