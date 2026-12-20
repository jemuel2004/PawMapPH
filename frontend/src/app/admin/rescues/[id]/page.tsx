import type { Metadata } from "next";
import Link from "next/link";
import { notFound } from "next/navigation";
import { Navigation, Phone } from "lucide-react";
import { LazyPointMap } from "@/components/map/lazy";
import { NoteDialog } from "@/components/rescue/note-dialog";
import { RescueTimeline } from "@/components/rescue/timeline";
import { RescueStatusBadge, UrgencyBadge } from "@/components/shared/status";
import { Badge } from "@/components/ui/badge";
import { buttonClass } from "@/components/ui/button";
import { DescriptionList, PageHeader, Panel, TextLink } from "@/components/ui/layout-bits";
import { requirePermission } from "@/services/auth";
import { can } from "@pawmap/shared/permissions";
import { RESCUE_ANIMAL_TYPES, RESCUE_OUTCOME_LABELS, RESCUE_SITUATIONS } from "@pawmap/shared/constants";
import { formatDateTime, formatDuration, formatRelative } from "@pawmap/shared/format";
import { directionsUrl, labelOf, telHref } from "@/utils";
import { AssignDialog, MergeButton, ReviewPanel, StatusDialog } from "./case-actions";
import { api } from "@/services/api-client";
import { type RescueDetail, type TimelineEntry } from "@pawmap/shared/types";

type RescueCase = {
  r: RescueDetail;
  timeline: TimelineEntry[];
  photos: string[];
  rescuers: { id: string; full_name: string; organization: string | null; availability: string; distance_km: number | null; within_coverage: boolean; active_cases: number; coverage_radius_km: number }[];
  duplicates: { other_id: number; other_ref: string; other_status: string; distance_m: number; score: number; reasons: string[]; other_created: Date }[];
};

export const metadata: Metadata = { title: "Rescue case" };

const hoursBetween = (a: Date | null, b: Date | null) => (a && b ? (b.getTime() - a.getTime()) / 3_600_000 : null);

export default async function AdminRescueCase({ params }: { params: Promise<{ id: string }> }) {
  const user = await requirePermission("rescues.view");
  const canEdit = can(user, "rescues.edit");
  const canDecide = can(user, "rescues.approve");
  const { id } = await params;
  if (!/^\d+$/.test(id)) notFound();
  const { r, timeline, photos, rescuers, duplicates } = await api<RescueCase>(`/api/admin/rescues/${id}`);
  const open = ["pending", "approved", "assigned", "accepted", "in_progress"].includes(r.status);
  const assignable = ["approved", "assigned", "accepted"].includes(r.status);

  return (
    <div className="animate-fade-in">
      <PageHeader
        breadcrumbs={[{ label: "Rescue reports", href: "/admin/rescues" }, { label: r.reference_code }]}
        title={`${labelOf(RESCUE_ANIMAL_TYPES, r.animal_type)}, ${labelOf(RESCUE_SITUATIONS, r.situation).toLowerCase()}`}
        meta={
          <>
            <RescueStatusBadge value={r.status} />
            <UrgencyBadge value={r.urgency} />
            {r.duplicate_ref && <Badge tone="neutral">Duplicate of {r.duplicate_ref}</Badge>}
          </>
        }
        actions={
          <>
            {canEdit && <NoteDialog reportId={r.id} staff triggerLabel="Add note" />}
            {canEdit && <StatusDialog reportId={r.id} current={r.status} />}
            {canDecide && assignable && <AssignDialog reportId={r.id} rescuers={rescuers} currentId={r.assigned_rescuer_id} />}
          </>
        }
      />

      {duplicates.length > 0 && (
        <div className="mb-6 rounded-lg border border-warning/50 bg-warning-soft p-4">
          <p className="text-sm font-medium text-warning-foreground">Possible duplicate</p>
          <ul className="mt-2 space-y-2">
            {duplicates.map((d) => (
              <li key={d.other_id} className="flex flex-wrap items-center gap-2 text-sm">
                <Link href={`/admin/rescues/${d.other_id}`} className="tap font-medium underline">{d.other_ref}</Link>
                <RescueStatusBadge value={d.other_status} />
                <span className="text-muted-foreground">{d.reasons.join(" · ")}</span>
                {canDecide && d.other_created < r.created_at && <MergeButton reportId={r.id} originalId={d.other_id} originalRef={d.other_ref} />}
              </li>
            ))}
          </ul>
        </div>
      )}

      <div className="grid gap-6 xl:grid-cols-[1.4fr_1fr]">
        <div className="space-y-6">
          {canDecide && r.status === "pending" && (
            <Panel title="Review this report" description="Approve it to send it to the rescue queue, or reject it with a reason the reporter can act on.">
              <ReviewPanel reportId={r.id} urgency={r.urgency} />
            </Panel>
          )}
          {r.outcome && (
            <Panel title="Outcome">
              <p className="font-medium">{labelOf(RESCUE_OUTCOME_LABELS, r.outcome)}</p>
              {r.outcome_notes && <p className="mt-1 text-sm text-muted-foreground">{r.outcome_notes}</p>}
              {r.outcome_shelter_name && <p className="mt-2 text-sm">Shelter: <TextLink href={can(user, "shelters.view") && `/admin/shelters/${r.outcome_shelter_id}`}>{r.outcome_shelter_name}</TextLink></p>}
              {r.outcome_service_name && <p className="mt-2 text-sm">Clinic: <TextLink href={can(user, "services.view") && `/admin/services/${r.outcome_service_id}`}>{r.outcome_service_name}</TextLink></p>}
            </Panel>
          )}
          <Panel title="Report">
            <p className="whitespace-pre-line text-sm">{r.description}</p>
            {photos.length > 0 && (
              <div className="mt-4 grid grid-cols-3 gap-2 sm:grid-cols-5">
                {photos.map((p) => (
                  <a key={p} href={`/api/files/${p}`} target="_blank" rel="noreferrer" className="overflow-hidden rounded-md border border-border">
                    {/* eslint-disable-next-line @next/next/no-img-element */}
                    <img src={`/api/files/${p}`} alt="Report photo" className="aspect-square w-full object-cover" loading="lazy" />
                  </a>
                ))}
              </div>
            )}
            <DescriptionList
              className="mt-4 border-t border-border pt-4"
              columns={3}
              items={[
                { label: "Animals", value: r.animal_count },
                { label: "Species", value: r.species_name ? <Link className="text-primary hover:underline" href={`/animals/${r.species_slug}`}>{r.species_name}</Link> : null },
                { label: "Reported", value: formatDateTime(r.created_at) },
                { label: "Reviewed", value: r.reviewed_at ? `${formatDateTime(r.reviewed_at)}${r.reviewer_name ? ` by ${r.reviewer_name}` : ""}` : null },
                { label: "Time to accept", value: formatDuration(hoursBetween(r.assigned_at, r.accepted_at)) },
                { label: "Time to resolve", value: r.resolved_at ? formatDuration(hoursBetween(r.created_at, r.resolved_at)) : open ? `Open for ${formatDuration(hoursBetween(r.created_at, new Date()))}` : null },
              ]}
            />
          </Panel>
          <Panel title="Timeline">
            <RescueTimeline entries={timeline} viewerId={user.id} viewer="staff" />
          </Panel>
        </div>

        <div className="space-y-6">
          <Panel title="Exact location" bodyClassName="p-0">
            <LazyPointMap lat={r.latitude} lng={r.longitude} className="h-60 rounded-none" />
            <div className="space-y-1 px-5 py-4 text-sm">
              <p>{[r.barangay_name && `Brgy. ${r.barangay_name}`, r.city_name, r.province_name, r.region_name].filter(Boolean).join(", ")}</p>
              {r.address && <p className="text-muted-foreground">{r.address}</p>}
              {r.landmark && <p className="text-muted-foreground">Landmark: {r.landmark}</p>}
              <a href={directionsUrl(r.latitude, r.longitude)} target="_blank" rel="noreferrer" className={buttonClass("secondary", "sm", "mt-2")}><Navigation /> Directions</a>
            </div>
          </Panel>
          <Panel title="Reporter">
            <p className="text-sm font-medium">{r.contact_name ?? r.reporter_name}</p>
            <p className="text-sm text-muted-foreground">{r.reporter_email}</p>
            {r.contact_phone && <a href={telHref(r.contact_phone)} className="tap mt-2 inline-flex items-center gap-1.5 text-sm text-primary hover:underline"><Phone className="size-4" /> {r.contact_phone}</a>}
          </Panel>
          <Panel title="Rescuer">
            {r.rescuer_name ? (
              <div className="text-sm">
                <p className="font-medium">{r.rescuer_name}</p>
                {r.rescuer_org && <p className="text-muted-foreground">{r.rescuer_org}</p>}
                {r.rescuer_phone && <a href={telHref(r.rescuer_phone)} className="tap mt-2 inline-flex items-center gap-1.5 text-primary hover:underline"><Phone className="size-4" /> {r.rescuer_phone}</a>}
                <p className="mt-2 text-xs text-muted-foreground">Assigned {r.assigned_at ? formatRelative(r.assigned_at) : ""}</p>
              </div>
            ) : (
              <div className="text-sm text-muted-foreground">
                {r.status === "pending" ? "A rescuer can be assigned once the report is approved." : r.status === "approved" ? "No rescuer yet." : "No rescuer was assigned."}
                {r.status === "approved" && rescuers[0] && (
                  <p className="mt-2">Nearest: <span className="text-foreground">{rescuers[0].full_name}</span>, {rescuers[0].distance_km} km away.</p>
                )}
              </div>
            )}
          </Panel>
        </div>
      </div>
    </div>
  );
}
