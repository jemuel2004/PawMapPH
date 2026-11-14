"use client";

import { useState } from "react";
import { submitApplication } from "@/actions/adoption";
import { AreaSelect, type AreaValue } from "@/components/forms/area-select";
import { useActionForm } from "@/hooks/use-action-form";
import { Button } from "@/components/ui/button";
import { Checkbox, Field, FieldGroup, Input, Select, Textarea } from "@/components/ui/form-controls";
import { HOME_OWNERSHIP_LABELS, HOME_TYPE_LABELS } from "@pawmap/shared/constants";

export function ApplicationForm({ listingId, animalName, defaultPhone }: { listingId: number; animalName: string; defaultPhone: string }) {
  const [area, setArea] = useState<AreaValue>({ region: "", province: "", city: "", barangay: "" });
  const { onSubmit, pending, errors, field } = useActionForm(submitApplication);
  return (
    <form onSubmit={onSubmit} className="mt-8 space-y-8" noValidate>
      <input type="hidden" name="listingId" value={listingId} />
      <FieldGroup title="Contact" description="The shelter uses this to schedule an interview or home visit.">
        <Field label="Mobile number" htmlFor="phone" required error={errors.phone} className="sm:max-w-xs">
          <Input {...field("phone")} type="tel" inputMode="tel" defaultValue={defaultPhone} autoComplete="tel" />
        </Field>
        <Field label="Home address" htmlFor="address" required error={errors.address}>
          <Input {...field("address")} autoComplete="street-address" placeholder="House number, street, barangay" />
        </Field>
        <Field label="City or municipality" optional>
          <AreaSelect value={area} onChange={setArea} depth="city" names={{ city: "cityCode" }} />
        </Field>
      </FieldGroup>

      <FieldGroup title="Your home" description={`Helps the shelter judge whether ${animalName} will be comfortable.`}>
        <div className="grid gap-4 sm:grid-cols-2">
          <Field label="Type of home" htmlFor="homeType" required error={errors.homeType}>
            <Select {...field("homeType")} defaultValue="">
              <option value="" disabled>Choose one</option>
              {Object.entries(HOME_TYPE_LABELS).map(([v, l]) => <option key={v} value={v}>{l}</option>)}
            </Select>
          </Field>
          <Field label="Do you own or rent?" htmlFor="homeOwnership" required error={errors.homeOwnership}>
            <Select {...field("homeOwnership")} defaultValue="">
              <option value="" disabled>Choose one</option>
              {Object.entries(HOME_OWNERSHIP_LABELS).map(([v, l]) => <option key={v} value={v}>{l}</option>)}
            </Select>
          </Field>
          <Field label="People in your household" htmlFor="householdSize" required error={errors.householdSize}>
            <Input {...field("householdSize")} type="number" min={1} max={30} defaultValue={1} inputMode="numeric" />
          </Field>
          <Field label="Hours the pet would be alone each day" htmlFor="hoursAlone" optional error={errors.hoursAlone}>
            <Input {...field("hoursAlone")} type="number" min={0} max={24} inputMode="numeric" />
          </Field>
        </div>
        <div className="flex flex-col gap-3 sm:flex-row sm:gap-8">
          <Checkbox name="hasYard" label="We have a fenced yard or outdoor space" />
          <Checkbox name="hasChildren" label="Children live with us" />
        </div>
        <Field label="Other pets at home" htmlFor="otherPets" optional error={errors.otherPets}>
          <Input {...field("otherPets")} placeholder="e.g. one neutered Aspin, two cats" />
        </Field>
      </FieldGroup>

      <FieldGroup title="About you">
        <Field label="Experience with pets" htmlFor="petExperience" optional error={errors.petExperience}>
          <Textarea {...field("petExperience")} rows={3} maxLength={1000} />
        </Field>
        <Field label={`Why do you want to adopt ${animalName}?`} htmlFor="reason" required error={errors.reason} hint="At least 20 characters.">
          <Textarea {...field("reason")} rows={4} maxLength={2000} />
        </Field>
        <div data-field="agree">
          <Checkbox name="agree" label="The information above is true, and I agree to a home check if the shelter asks for one." />
          {errors.agree && <p className="mt-1 text-xs text-danger-foreground" role="alert">{errors.agree}</p>}
        </div>
      </FieldGroup>

      <div className="flex justify-end border-t border-border pt-6">
        <Button type="submit" size="lg" loading={pending}>{pending ? "Sending…" : "Send application"}</Button>
      </div>
    </form>
  );
}
