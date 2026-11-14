import type { Metadata } from "next";
import Link from "next/link";
import { notFound } from "next/navigation";
import { LazyPointMap } from "@/components/map/lazy";
import { NoteDialog } from "@/components/rescue/note-dialog";
import { RescueProgress, RescueTimeline } from "@/components/rescue/timeline";
import { RescueStatusBadge, UrgencyBadge } from "@/components/shared/status";
import { DescriptionList, Panel } from "@/components/ui/layout-bits";
import { requireUser } from "@/services/auth";
import { RESCUE_ANIMAL_TYPES, RESCUE_OUTCOME_LABELS, RESCUE_SITUATIONS } from "@pawmap/shared/constants";
import { formatDateTime } from "@pawmap/shared/format";
import { labelOf } from "@/utils";
import { CancelReport } from "./cancel-report";
import { api } from "@/services/api-client";
import { type RescueDetail, type TimelineEntry } from "@pawmap/shared/types";
import { DetailTop } from "@/components/shared/share-button";

type MyReport = {
  r: RescueDetail;
  timeline: TimelineEntry[];
  photos: string[];
};

export const metadata: Metadata = { title: "Rescue report" };

export default async function MyReportDetail({ params }: { params: Promise<{ id: string }> }) {
  const user = await requireUser();
  const { id } = await params;
  if (!/^\d+$/.test(id)) notFound();
  const { r, timeline, photos } = await api<MyReport>(`/api/account/reports/${id}`);
  const open = !["resolved", "unable_to_locate", "rejected", "cancelled"].includes(r.status);

  return (
    <div>
      <div className="mb-5 flex flex-col gap-3 sm:flex-row sm:items-start sm:justify-between">
        <div>
          <DetailTop href="/account/reports" label="All reports" />
          <h2 className="mt-1 text-xl font-semibold">
            {labelOf(RESCUE_ANIMAL_TYPES, r.animal_type)}, {labelOf(RESCUE_SITUATIONS, r.situation).toLowerCase()}
          </h2>
          <div className="mt-2 flex flex-wrap items-center gap-2 text-sm text-muted-foreground">
            <span className="font-mono text-xs">{r.reference_code}</span>
            <RescueStatusBadge value={r.status} />
            <UrgencyBadge value={r.urgency} />
          </div>
        </div>
        <div className="flex gap-2">
          {open && <NoteDialog reportId={r.id} />}
          {["pending", "approved"].includes(r.status) && <CancelReport reportId={r.id} reference={r.reference_code} />}
        </div>
      </div>

      {(r.status === "rejected" || r.status === "cancelled") && r.status_reason && (
        <div className="mb-5 rounded-lg border border-border bg-surface-muted px-4 py-3 text-sm">
          <span className="font-medium">{r.status === "rejected" ? "Why it was not accepted: " : "Cancelled: "}</span>
          {r.status_reason}
        </div>
      )}
      {open && (
        <div className="mb-6 rounded-xl border border-border bg-surface p-4">
          <RescueProgress status={r.status} />
        </div>
      )}

      <div className="grid gap-6 lg:grid-cols-[1.4fr_1fr]">
        <div className="space-y-6">
          {r.outcome && (
            <Panel title="Outcome" className="border-success/40">
              <p className="font-medium">{labelOf(RESCUE_OUTCOME_LABELS, r.outcome)}</p>
              {r.outcome_notes && <p className="mt-1 text-sm text-muted-foreground">{r.outcome_notes}</p>}
              {r.outcome_shelter_name && (
                <p className="mt-2 text-sm">Now at <Link className="text-primary hover:underline" href={`/services/shelters/${r.outcome_shelter_slug}`}>{r.outcome_shelter_name}</Link></p>
              )}
              {r.outcome_service_name && (
                <p className="mt-2 text-sm">Referred to <Link className="text-primary hover:underline" href={`/services/vets/${r.outcome_service_slug}`}>{r.outcome_service_name}</Link></p>
              )}
            </Panel>
          )}
          <Panel title="What you reported">
            <p className="whitespace-pre-line text-sm">{r.description}</p>
            {photos.length > 0 && (
              <div className="mt-4 grid grid-cols-3 gap-2 sm:grid-cols-4">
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
              items={[
                { label: "Number of animals", value: r.animal_count },
                { label: "Species", value: r.species_name },
                { label: "Reported", value: formatDateTime(r.created_at) },
                { label: "Contact number", value: r.contact_phone },
              ]}
            />
          </Panel>
          <Panel title="Updates">
            <RescueTimeline entries={timeline} viewerId={user.id} viewer="reporter" />
          </Panel>
        </div>
        <div className="space-y-6">
          <Panel title="Location" bodyClassName="p-0">
            <LazyPointMap lat={r.latitude} lng={r.longitude} className="h-56 rounded-none" />
            <div className="space-y-1 px-5 py-4 text-sm">
              <p>{[r.barangay_name && `Brgy. ${r.barangay_name}`, r.city_name, r.province_name].filter(Boolean).join(", ")}</p>
              {r.address && <p className="text-muted-foreground">{r.address}</p>}
              {r.landmark && <p className="text-muted-foreground">Landmark: {r.landmark}</p>}
              <p className="pt-1 text-xs text-subtle-foreground">Only you, the team and the assigned rescuer see this exact location.</p>
            </div>
          </Panel>
          <Panel title="Who's handling it">
            {r.rescuer_name ? (
              <div className="text-sm">
                <p className="font-medium">{r.rescuer_name.split(" ")[0]} {r.rescuer_name.split(" ").slice(-1)[0]?.[0]}.</p>
                {r.rescuer_org && <p className="text-muted-foreground">{r.rescuer_org}</p>}
                <p className="mt-2 text-xs text-subtle-foreground">The rescuer may call the number on your report.</p>
              </div>
            ) : (
              <p className="text-sm text-muted-foreground">
                {r.status === "pending" ? "An administrator will review your report shortly." : r.status === "approved" ? "Verified. Waiting for an available rescuer." : "No rescuer was assigned."}
              </p>
            )}
          </Panel>
        </div>
      </div>
    </div>
  );
}
