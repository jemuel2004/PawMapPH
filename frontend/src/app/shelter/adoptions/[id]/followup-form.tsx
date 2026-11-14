"use client";

import { addFollowup } from "@/actions/shelter";
import { useActionForm } from "@/hooks/use-action-form";
import { Button } from "@/components/ui/button";
import { Field, Input, Radio, Select, Textarea } from "@/components/ui/form-controls";
import { FOLLOWUP_METHOD_LABELS, WELLBEING_LABELS } from "@pawmap/shared/constants";
import { todayInManila } from "@pawmap/shared/format";

const HINTS = {
  thriving: "Settled in and well cared for.",
  adjusting: "Still settling; normal for the first weeks.",
  concerns: "Health, care or fit problems to watch.",
  returned: "The animal is back with you. Their record reopens.",
} as const;

export function FollowupForm({ adoptionId, animal }: { adoptionId: number; animal: string }) {
  const { onSubmit, pending, errors, field } = useActionForm(addFollowup, { resetOnSuccess: true });
  return (
    <form onSubmit={onSubmit} className="space-y-4" noValidate>
      <input type="hidden" name="adoptionId" value={adoptionId} />
      <div className="grid gap-4 sm:grid-cols-2">
        <Field label="Date" htmlFor="followupDate" required error={errors.followupDate}>
          <Input {...field("followupDate")} type="date" max={todayInManila()} defaultValue={todayInManila()} />
        </Field>
        <Field label="How you checked in" htmlFor="method" required>
          <Select {...field("method")} defaultValue="phone_call">
            {Object.entries(FOLLOWUP_METHOD_LABELS).map(([v, l]) => <option key={v} value={v}>{l}</option>)}
          </Select>
        </Field>
      </div>
      <fieldset data-field="wellbeing">
        <legend className="mb-2 text-sm font-medium">How is {animal} doing?</legend>
        <div className="grid gap-3 sm:grid-cols-2">
          {(Object.keys(WELLBEING_LABELS) as (keyof typeof WELLBEING_LABELS)[]).map((k) => (
            <Radio key={k} name="wellbeing" value={k} defaultChecked={k === "thriving"} label={WELLBEING_LABELS[k]} description={HINTS[k]} />
          ))}
        </div>
      </fieldset>
      <Field label="Notes" htmlFor="notes" optional hint="Required unless the animal is thriving." error={errors.notes}>
        <Textarea {...field("notes")} rows={3} maxLength={2000} />
      </Field>
      <div className="flex justify-end"><Button type="submit" loading={pending}>Save follow-up</Button></div>
    </form>
  );
}
