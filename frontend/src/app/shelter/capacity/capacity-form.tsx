"use client";

import { updateCapacity } from "@/actions/shelter";
import { useActionForm } from "@/hooks/use-action-form";
import { Button } from "@/components/ui/button";
import { Checkbox, Field, Input } from "@/components/ui/form-controls";

export function CapacityForm({ total, acceptsIntake, inCare }: { total: number | null; acceptsIntake: boolean; inCare: number }) {
  const { onSubmit, pending, errors, field } = useActionForm(updateCapacity);
  return (
    <form onSubmit={onSubmit} className="space-y-4" noValidate>
      <Field label="Total spaces" htmlFor="capacityTotal" required error={errors.capacityTotal} hint={`You have ${inCare} animal${inCare === 1 ? "" : "s"} in care now. Free spaces update automatically as animals arrive and leave.`}>
        <Input {...field("capacityTotal")} type="number" min={0} max={10000} defaultValue={total ?? ""} className="w-32" />
      </Field>
      <Checkbox name="acceptsIntake" defaultChecked={acceptsIntake} label="Accepting new animals" description="Turn off when you're full or can't take animals for a while. Rescuers will be pointed elsewhere." />
      <Button type="submit" loading={pending}>Save capacity</Button>
    </form>
  );
}
