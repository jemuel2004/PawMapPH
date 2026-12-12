"use client";

import { CalendarClock, CircleCheck, CircleX, HeartHandshake, Search } from "lucide-react";
import { useState } from "react";
import { recordAdoption, saveApplicationNotes, updateApplication } from "@/actions/shelter";
import { useActionForm } from "@/hooks/use-action-form";
import { Button } from "@/components/ui/button";
import { Dialog, DialogContent, DialogTrigger } from "@/components/ui/dialog";
import { Field, Input, Textarea } from "@/components/ui/form-controls";
import { todayInManila } from "@pawmap/shared/format";

type Step = { status: "under_review" | "interview" | "approved" | "rejected"; label: string; icon: React.ReactNode; variant: "primary" | "secondary" | "danger"; noteLabel: string; noteHint: string; requireNote?: boolean };

const STEPS: Record<string, Step> = {
  under_review: { status: "under_review", label: "Start review", icon: <Search />, variant: "secondary", noteLabel: "Message to the applicant", noteHint: "Optional. e.g. We're checking your references this week." },
  interview: { status: "interview", label: "Schedule interview", icon: <CalendarClock />, variant: "secondary", noteLabel: "Interview details", noteHint: "When and how: date, time, place or video call link." },
  approved: { status: "approved", label: "Approve", icon: <CircleCheck />, variant: "primary", noteLabel: "Next steps for the applicant", noteHint: "e.g. Please visit on Saturday to meet Bantay and sign the adoption agreement." },
  rejected: { status: "rejected", label: "Decline", icon: <CircleX />, variant: "danger", noteLabel: "Reason", noteHint: "Be kind and specific. The applicant sees this.", requireNote: true },
};

const NEXT: Record<string, (keyof typeof STEPS)[]> = {
  submitted: ["under_review", "interview", "approved", "rejected"],
  under_review: ["interview", "approved", "rejected"],
  interview: ["approved", "rejected"],
  approved: ["rejected"],
};

function StepDialog({ applicationId, step, applicant }: { applicationId: number; step: Step; applicant: string }) {
  const [open, setOpen] = useState(false);
  const { onSubmit, pending, errors, field } = useActionForm(updateApplication, { onSuccess: () => setOpen(false) });
  return (
    <Dialog open={open} onOpenChange={(o) => !pending && setOpen(o)}>
      <DialogTrigger asChild><Button variant={step.variant === "danger" ? "danger-ghost" : step.variant}>{step.icon} {step.label}</Button></DialogTrigger>
      <DialogContent title={`${step.label}: ${applicant}`} description={`${applicant} is notified when you save.`}>
        <form onSubmit={onSubmit} className="space-y-4" noValidate>
          <input type="hidden" name="applicationId" value={applicationId} />
          <input type="hidden" name="status" value={step.status} />
          <Field label={step.noteLabel} htmlFor="note" required={step.requireNote} optional={!step.requireNote} hint={step.noteHint} error={errors.note}>
            <Textarea {...field("note")} rows={3} maxLength={1000} autoFocus />
          </Field>
          <div className="flex justify-end gap-2 border-t border-border pt-4">
            <Button variant="secondary" onClick={() => setOpen(false)} disabled={pending}>Cancel</Button>
            <Button type="submit" variant={step.variant === "danger" ? "danger" : "primary"} loading={pending}>{step.label}</Button>
          </div>
        </form>
      </DialogContent>
    </Dialog>
  );
}

export function ApplicationActions({ applicationId, status, applicant, animal, canReview, canComplete }: {
  applicationId: number; status: string; applicant: string; animal: string; canReview: boolean; canComplete: boolean;
}) {
  const steps = canReview ? (NEXT[status] ?? []) : [];
  const complete = canComplete && status === "approved";
  if (!steps.length && !complete) return null;
  return (
    <div className="mt-3 flex flex-wrap gap-2">
      {complete && <CompleteAdoption applicationId={applicationId} applicant={applicant} animal={animal} />}
      {steps.map((s) => <StepDialog key={s} applicationId={applicationId} step={STEPS[s]} applicant={applicant} />)}
    </div>
  );
}

function CompleteAdoption({ applicationId, applicant, animal }: { applicationId: number; applicant: string; animal: string }) {
  const [open, setOpen] = useState(false);
  const { onSubmit, pending, errors, field } = useActionForm(recordAdoption, { onSuccess: () => setOpen(false) });
  return (
    <Dialog open={open} onOpenChange={(o) => !pending && setOpen(o)}>
      <DialogTrigger asChild><Button><HeartHandshake /> Complete adoption</Button></DialogTrigger>
      <DialogContent title={`${animal} goes home with ${applicant}`} description="Records the adoption, closes the listing and lets other applicants know.">
        <form onSubmit={onSubmit} className="space-y-4" noValidate>
          <input type="hidden" name="applicationId" value={applicationId} />
          <div className="grid gap-4 sm:grid-cols-2">
            <Field label="Adoption date" htmlFor="adoptedOn" required error={errors.adoptedOn}><Input {...field("adoptedOn")} type="date" max={todayInManila()} defaultValue={todayInManila()} /></Field>
            <Field label="Fee paid (₱)" htmlFor="feePaid" optional error={errors.feePaid}><Input {...field("feePaid")} type="number" min={0} step="1" /></Field>
          </div>
          <Field label="Notes" htmlFor="notes" optional><Textarea {...field("notes")} rows={2} placeholder="e.g. Signed agreement, first vet visit booked." /></Field>
          <div className="flex justify-end gap-2 border-t border-border pt-4">
            <Button variant="secondary" onClick={() => setOpen(false)} disabled={pending}>Cancel</Button>
            <Button type="submit" loading={pending}>Record adoption</Button>
          </div>
        </form>
      </DialogContent>
    </Dialog>
  );
}

export function InternalNotes({ applicationId, notes }: { applicationId: number; notes: string | null }) {
  const { onSubmit, pending, field } = useActionForm(saveApplicationNotes);
  return (
    <form onSubmit={onSubmit} className="space-y-3" noValidate>
      <input type="hidden" name="applicationId" value={applicationId} />
      <Textarea {...field("internalNotes")} aria-label="Team notes" rows={5} defaultValue={notes ?? ""} maxLength={4000} placeholder="Reference checks, home visit, impressions from the interview." />
      <div className="flex justify-end"><Button type="submit" size="sm" variant="secondary" loading={pending}>Save notes</Button></div>
    </form>
  );
}
