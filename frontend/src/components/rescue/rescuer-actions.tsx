"use client";

import { CircleCheck, MapPinOff, Play, Undo2 } from "lucide-react";
import { useState, useTransition } from "react";
import { setAvailability } from "@/actions/rescuer";
import { rescuerRespond, rescuerResolve } from "@/actions/rescues";
import { useActionForm } from "@/hooks/use-action-form";
import { PhotoUploader } from "@/components/forms/photo-uploader";
import { Button } from "@/components/ui/button";
import { Dialog, DialogContent, DialogTrigger } from "@/components/ui/dialog";
import { Field, Select, Textarea } from "@/components/ui/form-controls";
import { RESCUE_OUTCOME_LABELS, RESCUER_AVAILABILITY_LABELS, SERVICE_TYPE_LABELS, type RescuerAvailability } from "@pawmap/shared/constants";
import { toastResult } from "@/utils/toast";
import { cn, labelOf } from "@/utils";

function respondData(reportId: number, response: string, note?: string) {
  const fd = new FormData();
  fd.set("reportId", String(reportId));
  fd.set("response", response);
  if (note) fd.set("note", note);
  return fd;
}

/** Segmented control for the rescuer's availability; saves immediately. */
export function AvailabilitySwitch({ value }: { value: RescuerAvailability }) {
  const [current, setCurrent] = useState(value);
  const [pending, start] = useTransition();
  return (
    <div role="radiogroup" aria-label="Your availability" className="inline-flex rounded-md border border-border bg-surface p-0.5">
      {(Object.keys(RESCUER_AVAILABILITY_LABELS) as RescuerAvailability[]).map((k) => (
        <button
          key={k}
          role="radio"
          aria-checked={current === k}
          disabled={pending}
          onClick={() => {
            if (k === current) return;
            const previous = current;
            setCurrent(k);
            start(async () => {
              const r = await setAvailability(k);
              toastResult(r);
              if (!r.ok) setCurrent(previous);
            });
          }}
          className={cn(
            "flex h-8 items-center gap-1.5 rounded px-3 text-sm transition-colors disabled:opacity-70",
            current === k ? "bg-foreground text-background" : "text-muted-foreground hover:text-foreground",
          )}
        >
          <span className={cn("size-2 rounded-full", k === "available" ? "bg-success" : k === "busy" ? "bg-warning" : "bg-subtle-foreground")} aria-hidden />
          {RESCUER_AVAILABILITY_LABELS[k]}
        </button>
      ))}
    </div>
  );
}

export function QuickAccept({ reportId, refCode }: { reportId: number; refCode: string }) {
  const [pending, start] = useTransition();
  return (
    <Button size="sm" loading={pending} onClick={() => start(async () => toastResult(await rescuerRespond(respondData(reportId, "accept"))))} aria-label={`Accept ${refCode}`}>
      Accept
    </Button>
  );
}

/** A response that needs a short explanation (decline, unable to locate). */
function NoteResponse({ reportId, response, trigger, title, description, label, placeholder, tone = "secondary" }: {
  reportId: number; response: "decline" | "unable"; trigger: React.ReactNode; title: string; description: string; label: string; placeholder: string; tone?: "secondary" | "danger";
}) {
  const [open, setOpen] = useState(false);
  const { onSubmit, pending, errors, field } = useActionForm(rescuerRespond, { onSuccess: () => setOpen(false) });
  return (
    <Dialog open={open} onOpenChange={(o) => !pending && setOpen(o)}>
      <DialogTrigger asChild>{trigger}</DialogTrigger>
      <DialogContent title={title} description={description}>
        <form onSubmit={onSubmit} className="space-y-4" noValidate>
          <input type="hidden" name="reportId" value={reportId} />
          <input type="hidden" name="response" value={response} />
          <Field label="Note" htmlFor="note" required error={errors.note}>
            <Textarea {...field("note")} rows={3} maxLength={1000} autoFocus placeholder={placeholder} />
          </Field>
          <div className="flex justify-end gap-2 border-t border-border pt-4">
            <Button variant="secondary" onClick={() => setOpen(false)} disabled={pending}>Cancel</Button>
            <Button type="submit" variant={tone === "danger" ? "danger" : "primary"} loading={pending}>{label}</Button>
          </div>
        </form>
      </DialogContent>
    </Dialog>
  );
}

type Destinations = {
  shelters: { id: string; name: string; distance_km: number; accepts_intake: boolean; capacity_available: number | null }[];
  services: { id: number; name: string; distance_km: number; service_type: string }[];
};

function ResolveDialog({ reportId, destinations, primary }: { reportId: number; destinations: Destinations; primary: boolean }) {
  const [open, setOpen] = useState(false);
  const [outcome, setOutcome] = useState("");
  const [uploading, setUploading] = useState(false);
  const { onSubmit, pending, errors, field } = useActionForm(rescuerResolve, { onSuccess: () => setOpen(false) });
  return (
    <Dialog open={open} onOpenChange={(o) => !pending && setOpen(o)}>
      <DialogTrigger asChild>
        <Button variant={primary ? "primary" : "secondary"}><CircleCheck /> Record outcome</Button>
      </DialogTrigger>
      <DialogContent title="Record the outcome" description="This closes the case and tells the reporter what happened." size="lg">
        <form onSubmit={onSubmit} className="space-y-4" noValidate>
          <input type="hidden" name="reportId" value={reportId} />
          <Field label="Outcome" htmlFor="outcome" required error={errors.outcome}>
            <Select {...field("outcome")} value={outcome} onChange={(e) => setOutcome(e.target.value)}>
              <option value="" disabled>Choose what happened</option>
              {Object.entries(RESCUE_OUTCOME_LABELS).map(([v, l]) => <option key={v} value={v}>{l}</option>)}
            </Select>
          </Field>
          {outcome === "taken_to_shelter" && (
            <Field label="Shelter" htmlFor="shelterId" required error={errors.shelterId} hint={destinations.shelters.length ? "Verified shelters, nearest first." : undefined}>
              {destinations.shelters.length ? (
                <Select {...field("shelterId")} defaultValue="">
                  <option value="" disabled>Choose a shelter</option>
                  {destinations.shelters.map((s) => (
                    <option key={s.id} value={s.id}>
                      {s.name} · {s.distance_km} km{s.capacity_available != null ? ` · ${s.capacity_available} spaces` : ""}{s.accepts_intake ? "" : " · not taking intake"}
                    </option>
                  ))}
                </Select>
              ) : <p className="text-sm text-muted-foreground">No verified shelters are listed yet. Choose another outcome and name the shelter in your notes.</p>}
            </Field>
          )}
          {outcome === "referred_to_vet" && (
            <Field label="Clinic" htmlFor="serviceId" required error={errors.serviceId} hint="Nearest first.">
              <Select {...field("serviceId")} defaultValue="">
                <option value="" disabled>Choose a clinic</option>
                {destinations.services.map((s) => <option key={s.id} value={s.id}>{s.name} · {labelOf(SERVICE_TYPE_LABELS, s.service_type)} · {s.distance_km} km</option>)}
              </Select>
            </Field>
          )}
          <Field label="What happened" htmlFor="notes" required error={errors.notes} hint="Condition of the animal, what you did and where it is now.">
            <Textarea {...field("notes")} rows={4} maxLength={2000} />
          </Field>
          <Field label="Photos" optional>
            <PhotoUploader entity="rescue_update" max={4} onBusyChange={setUploading} />
          </Field>
          <div className="flex justify-end gap-2 border-t border-border pt-4">
            <Button variant="secondary" onClick={() => setOpen(false)} disabled={pending}>Cancel</Button>
            <Button type="submit" loading={pending} disabled={uploading}>Close the case</Button>
          </div>
        </form>
      </DialogContent>
    </Dialog>
  );
}

/** The next steps a rescuer can take on a case, depending on its status. */
export function CaseActions({ reportId, status, destinations }: { reportId: number; status: string; destinations: Destinations }) {
  const [pending, start] = useTransition();
  const respond = (response: "accept" | "start") => start(async () => toastResult(await rescuerRespond(respondData(reportId, response))));
  const decline = (
    <NoteResponse
      reportId={reportId}
      response="decline"
      trigger={<Button variant="ghost"><Undo2 /> Decline</Button>}
      title="Decline this case?"
      description="It goes back to the coordinators to assign someone else."
      label="Decline case"
      placeholder="e.g. Too far from my area tonight, or I'm already on another rescue."
    />
  );
  const unable = (
    <NoteResponse
      reportId={reportId}
      response="unable"
      trigger={<Button variant="secondary"><MapPinOff /> Unable to locate</Button>}
      title="Close as unable to locate?"
      description="The reporter is told the animal couldn't be found. They can report again if it returns."
      label="Close case"
      placeholder="Where did you search, and for how long?"
      tone="danger"
    />
  );

  if (status === "assigned") {
    return (
      <div className="flex flex-wrap gap-2">
        <Button loading={pending} onClick={() => respond("accept")}><CircleCheck /> Accept case</Button>
        {decline}
      </div>
    );
  }
  if (status === "accepted") {
    return (
      <div className="flex flex-wrap gap-2">
        <Button loading={pending} onClick={() => respond("start")}><Play /> I&apos;m on my way</Button>
        <ResolveDialog reportId={reportId} destinations={destinations} primary={false} />
        {unable}
        {decline}
      </div>
    );
  }
  if (status === "in_progress") {
    return (
      <div className="flex flex-wrap gap-2">
        <ResolveDialog reportId={reportId} destinations={destinations} primary />
        {unable}
      </div>
    );
  }
  return null;
}

