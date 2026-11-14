"use client";

import { ArrowRightLeft, HeartHandshake } from "lucide-react";
import { useState } from "react";
import { recordAdoption, setAnimalStatus } from "@/actions/shelter";
import { useActionForm } from "@/hooks/use-action-form";
import { Button } from "@/components/ui/button";
import { Dialog, DialogContent, DialogTrigger } from "@/components/ui/dialog";
import { Field, Input, Select, Textarea } from "@/components/ui/form-controls";
import { todayInManila } from "@pawmap/shared/format";

const STATUS_OPTIONS = {
  in_care: "Back in our care",
  transferred: "Transferred to another shelter",
  returned_to_owner: "Returned to owner",
  deceased: "Passed away",
} as const;

export function StatusDialog({ animalId, name, current }: { animalId: number; name: string; current: string }) {
  const [open, setOpen] = useState(false);
  const { onSubmit, pending, errors, field } = useActionForm(setAnimalStatus, { onSuccess: () => setOpen(false) });
  const choices = Object.entries(STATUS_OPTIONS).filter(([k]) => k !== current && !(k === "in_care" && ["in_care", "available", "reserved"].includes(current)));
  return (
    <Dialog open={open} onOpenChange={(o) => !pending && setOpen(o)}>
      <DialogTrigger asChild><Button variant="secondary"><ArrowRightLeft /> Change status</Button></DialogTrigger>
      <DialogContent title={`Update ${name}'s status`} description="Leaving your care closes any adoption listing and open applications.">
        <form onSubmit={onSubmit} className="space-y-4" noValidate>
          <input type="hidden" name="animalId" value={animalId} />
          <Field label="New status" htmlFor="status" required error={errors.status}>
            <Select {...field("status")} defaultValue="">
              <option value="" disabled>Choose</option>
              {choices.map(([v, l]) => <option key={v} value={v}>{l}</option>)}
            </Select>
          </Field>
          <Field label="Date" htmlFor="date" required error={errors.date}><Input {...field("date")} type="date" max={todayInManila()} defaultValue={todayInManila()} /></Field>
          <Field label="Note" htmlFor="note" optional><Textarea {...field("note")} rows={2} placeholder="e.g. Transferred to Bantay Buhay for specialist care." /></Field>
          <div className="flex justify-end gap-2 border-t border-border pt-4">
            <Button variant="secondary" onClick={() => setOpen(false)} disabled={pending}>Cancel</Button>
            <Button type="submit" loading={pending}>Update status</Button>
          </div>
        </form>
      </DialogContent>
    </Dialog>
  );
}

/** Adoption without an online application (walk-in adopter). */
export function WalkInAdoption({ animalId, name, applicationsOpen }: { animalId: number; name: string; applicationsOpen: number }) {
  const [open, setOpen] = useState(false);
  const { onSubmit, pending, errors, field } = useActionForm(recordAdoption, { onSuccess: () => setOpen(false) });
  return (
    <Dialog open={open} onOpenChange={(o) => !pending && setOpen(o)}>
      <DialogTrigger asChild><Button variant="secondary"><HeartHandshake /> Record adoption</Button></DialogTrigger>
      <DialogContent
        title={`Record ${name}'s adoption`}
        description={applicationsOpen ? `${applicationsOpen} online application${applicationsOpen === 1 ? " is" : "s are"} still open and will be closed. To adopt through an application, approve it and complete it there.` : "For adopters who applied in person."}
      >
        <form onSubmit={onSubmit} className="space-y-4" noValidate>
          <input type="hidden" name="animalId" value={animalId} />
          <div className="grid gap-4 sm:grid-cols-2">
            <Field label="Adopter's name" htmlFor="adopterName" required error={errors.adopterName}><Input {...field("adopterName")} autoComplete="off" /></Field>
            <Field label="Adopter's phone" htmlFor="adopterPhone" optional error={errors.adopterPhone}><Input {...field("adopterPhone")} type="tel" /></Field>
            <Field label="Adoption date" htmlFor="adoptedOn" required error={errors.adoptedOn}><Input {...field("adoptedOn")} type="date" max={todayInManila()} defaultValue={todayInManila()} /></Field>
            <Field label="Fee paid (₱)" htmlFor="feePaid" optional error={errors.feePaid}><Input {...field("feePaid")} type="number" min={0} step="1" /></Field>
          </div>
          <Field label="Notes" htmlFor="notes" optional><Textarea {...field("notes")} rows={2} /></Field>
          <div className="flex justify-end gap-2 border-t border-border pt-4">
            <Button variant="secondary" onClick={() => setOpen(false)} disabled={pending}>Cancel</Button>
            <Button type="submit" loading={pending}>Record adoption</Button>
          </div>
        </form>
      </DialogContent>
    </Dialog>
  );
}
