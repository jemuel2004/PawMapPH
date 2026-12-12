import type { Metadata } from "next";
import Link from "next/link";
import { notFound } from "next/navigation";
import { Lock, Navigation, Phone } from "lucide-react";
import { LazyPointMap } from "@/components/map/lazy";
import { NoteDialog } from "@/components/rescue/note-dialog";
import { CaseActions } from "@/components/rescue/rescuer-actions";
import { RescueProgress, RescueTimeline } from "@/components/rescue/timeline";
import { RescueStatusBadge, UrgencyBadge } from "@/components/shared/status";
import { buttonClass } from "@/components/ui/button";
import { DescriptionList, PageHeader, Panel } from "@/components/ui/layout-bits";
import { requirePermission } from "@/services/auth";
import { can } from "@pawmap/shared/permissions";
import { RESCUE_ANIMAL_TYPES, RESCUE_OUTCOME_LABELS, RESCUE_SITUATIONS } from "@pawmap/shared/constants";
import { formatCoordinate, formatDateTime, formatRelative } from "@pawmap/shared/format";
import { directionsUrl, labelOf, telHref } from "@/utils";
import { api } from "@/services/api-client";
import { type RescueDetail, type TimelineEntry } from "@pawmap/shared/types";

type CaseDetail = {
  r: RescueDetail;
  open: boolean;
  timeline: TimelineEntry[];
  photos: string[];
  destinations: { shelters: { id: string; name: string; distance_km: number; accepts_intake: boolean; capacity_available: number | null }[]; services: { id: number; name: string; distance_km: number; service_type: string }[] };
  distance: { km: number | null };
};

export const metadata: Metadata = { title: "Rescue case" };

export default async function RescuerCase({ params }: { params: Promise<{ id: string }> }) {
  const user = await requirePermission("cases.view");
  const canEdit = can(user, "cases.edit");
  const { id } = await params;
  if (!/^\d+$/.test(id)) notFound();
  const { r, open, timeline, photos, destinations, distance } = await api<CaseDetail>(`/api/rescuer/cases/${id}`);
  const place = [r.barangay_name && `Brgy. ${r.barangay_name}`, r.city_name, r.province_name].filter(Boolean).join(", ");

  return (
    <div className="animate-fade-in">
      <PageHeader
        breadcrumbs={[{ label: open ? "Assigned cases" : "Rescue history", href: open ? "/rescuer/cases" : "/rescuer/history" }, { label: r.reference_code }]}
        title={`${r.animal_count > 1 ? `${r.animal_count} × ` : ""}${labelOf(RESCUE_ANIMAL_TYPES, r.animal_type)}, ${labelOf(RESCUE_SITUATIONS, r.situation).toLowerCase()}`}
        meta={
          <>
            <RescueStatusBadge value={r.status} />
            <UrgencyBadge value={r.urgency} />
          </>
        }
        actions={open && canEdit && <NoteDialog reportId={r.id} staff triggerLabel="Add note or photos" />}
      />

      {open && (
        <div className="mb-6 rounded-xl border border-border bg-surface p-4 sm:p-5">
          <RescueProgress status={r.status} />
          {canEdit && (
            <div className="mt-4 border-t border-border pt-4">
              <CaseActions reportId={r.id} status={r.status} destinations={destinations} />
            </div>
          )}
        </div>
      )}

      <div className="grid gap-6 xl:grid-cols-[1.4fr_1fr]">
        <div className="space-y-6">
          {r.outcome && (
            <Panel title="Outcome">
              <p className="font-medium">{labelOf(RESCUE_OUTCOME_LABELS, r.outcome)}</p>
              {r.outcome_notes && <p className="mt-1 whitespace-pre-line text-sm text-muted-foreground">{r.outcome_notes}</p>}
              {r.outcome_shelter_name && <p className="mt-2 text-sm">Shelter: <Link className="text-primary hover:underline" href={`/services/shelters/${r.outcome_shelter_slug}`}>{r.outcome_shelter_name}</Link></p>}
              {r.outcome_service_name && <p className="mt-2 text-sm">Clinic: <Link className="text-primary hover:underline" href={`/services/vets/${r.outcome_service_slug}`}>{r.outcome_service_name}</Link></p>}
              <p className="mt-2 text-xs text-subtle-foreground">Closed {r.resolved_at ? formatDateTime(r.resolved_at) : ""}</p>
            </Panel>
          )}
          {r.status === "unable_to_locate" && r.status_reason && (
            <Panel title="Closed as unable to locate"><p className="text-sm text-muted-foreground">{r.status_reason}</p></Panel>
          )}
          <Panel title="What the reporter saw">
            <p className="whitespace-pre-line text-sm">{r.description}</p>
            {photos.length > 0 && (
              <div className="mt-4 grid grid-cols-3 gap-2 sm:grid-cols-4">
                {photos.map((p) => (
                  <a key={p} href={`/api/files/${p}`} target="_blank" rel="noreferrer" className="overflow-hidden rounded-md border border-border">
                    {/* eslint-disable-next-line @next/next/no-img-element */}
                    <img src={`/api/files/${p}`} alt="Photo from the reporter" className="aspect-square w-full object-cover" loading="lazy" />
                  </a>
                ))}
              </div>
            )}
            <DescriptionList
              className="mt-4 border-t border-border pt-4"
              columns={3}
              items={[
                { label: "Animals", value: r.animal_count },
                { label: "Species", value: r.species_name },
                { label: "Reported", value: formatDateTime(r.created_at) },
                { label: "Assigned to you", value: r.assigned_at && formatRelative(r.assigned_at) },
                { label: "Accepted", value: r.accepted_at && formatRelative(r.accepted_at) },
                { label: "Started", value: r.started_at && formatRelative(r.started_at) },
              ]}
            />
          </Panel>
          <Panel title="Case timeline">
            <RescueTimeline entries={timeline} viewerId={user.id} viewer="staff" />
          </Panel>
        </div>

        <div className="space-y-6">
          <Panel title="Location" bodyClassName="p-0">
            <LazyPointMap lat={r.latitude} lng={r.longitude} className="h-64 rounded-none" />
            <div className="space-y-1 px-5 py-4 text-sm">
              {place && <p className="font-medium">{place}</p>}
              {r.address && <p className="text-muted-foreground">{r.address}</p>}
              {r.landmark && <p><span className="text-muted-foreground">Landmark:</span> {r.landmark}</p>}
              <p className="text-xs text-subtle-foreground">
                {formatCoordinate(r.latitude, r.longitude)}
                {distance?.km != null && ` · ${distance.km} km from your base`}
              </p>
              <a href={directionsUrl(r.latitude, r.longitude)} target="_blank" rel="noreferrer" className={buttonClass("secondary", "sm", "mt-2")}><Navigation /> Get directions</a>
            </div>
          </Panel>
          <Panel title="Reporter">
            <p className="text-sm font-medium">{r.contact_name ?? r.reporter_name}</p>
            {open ? (
              r.contact_phone ? (
                <a href={telHref(r.contact_phone)} className="mt-2 inline-flex items-center gap-1.5 text-sm text-primary hover:underline"><Phone className="size-4" /> {r.contact_phone}</a>
              ) : <p className="mt-1 text-sm text-muted-foreground">No phone number given. Add a note to ask questions; the reporter is notified.</p>
            ) : (
              <p className="mt-1 flex items-center gap-1.5 text-xs text-muted-foreground"><Lock className="size-3.5" aria-hidden /> Contact details are hidden once a case is closed.</p>
            )}
          </Panel>
        </div>
      </div>
    </div>
  );
}
