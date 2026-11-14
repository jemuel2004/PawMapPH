"use client";

import { useState } from "react";
import { updateRescuerProfile } from "@/actions/rescuer";
import { useActionForm } from "@/hooks/use-action-form";
import { LazyLocationPicker } from "@/components/map/lazy";
import { Button } from "@/components/ui/button";
import { Checkbox, Field, Input, Radio } from "@/components/ui/form-controls";
import { Panel } from "@/components/ui/layout-bits";
import { RESCUER_AVAILABILITY_LABELS, RESCUER_SKILLS } from "@pawmap/shared/constants";
import type { RescuerProfile } from "@pawmap/shared/types";

const AVAILABILITY_HINTS = {
  available: "You can take new cases.",
  busy: "You're on a rescue. Coordinators will ask others first.",
  off_duty: "You won't be suggested for new cases.",
} as const;

export function RescuerProfileForm({ fullName, phone, profile: p }: { fullName: string; phone: string | null; profile: RescuerProfile }) {
  const { onSubmit, pending, errors, field } = useActionForm(updateRescuerProfile);
  const [coverage, setCoverage] = useState(p.coverage_radius_km);
  const base = p.base_latitude != null && p.base_longitude != null ? { lat: p.base_latitude, lng: p.base_longitude } : null;
  return (
    <form onSubmit={onSubmit} className="space-y-6" noValidate>
      <Panel title="Contact">
        <div className="grid gap-4 sm:grid-cols-2">
          <Field label="Full name" htmlFor="fullName" error={errors.fullName}><Input {...field("fullName")} defaultValue={fullName} autoComplete="name" /></Field>
          <Field label="Mobile number" htmlFor="phone" optional hint="Shared with coordinators and the reporter on your active cases." error={errors.phone}>
            <Input {...field("phone")} type="tel" defaultValue={phone ?? ""} autoComplete="tel" placeholder="0917 123 4567" />
          </Field>
          <Field label="Group or organization" htmlFor="organization" optional error={errors.organization}><Input {...field("organization")} defaultValue={p.organization ?? ""} /></Field>
        </div>
      </Panel>

      <Panel title="Availability">
        <fieldset className="grid gap-3 sm:grid-cols-3">
          <legend className="sr-only">Availability</legend>
          {(Object.keys(RESCUER_AVAILABILITY_LABELS) as (keyof typeof RESCUER_AVAILABILITY_LABELS)[]).map((k) => (
            <Radio key={k} name="availability" value={k} defaultChecked={p.availability === k} label={RESCUER_AVAILABILITY_LABELS[k]} description={AVAILABILITY_HINTS[k]} />
          ))}
        </fieldset>
      </Panel>

      <Panel title="Base and coverage" description="Where you usually respond from. It's never shown to the public.">
        <div className="space-y-4">
          <LazyLocationPicker
            defaultValue={base}
            names={{ lat: "latitude", lng: "longitude", region: "_region", province: "_province", city: "_city", barangay: "_barangay" }}
            error={errors.latitude}
          />
          <div className="grid gap-4 sm:grid-cols-2">
            <Field label="Base address or area" htmlFor="baseAddress" optional error={errors.baseAddress}>
              <Input {...field("baseAddress")} defaultValue={p.base_address ?? ""} placeholder="e.g. Barangay Teachers Village, Quezon City" />
            </Field>
            <Field label={`Coverage: ${coverage} km`} htmlFor="coverage" hint="How far you can usually travel to a rescue." error={errors.coverage}>
              <input
                {...field("coverage")}
                type="range"
                min={1}
                max={100}
                step={1}
                value={coverage}
                onChange={(e) => setCoverage(Number(e.target.value))}
                className="mt-2 w-full accent-primary"
              />
            </Field>
          </div>
        </div>
      </Panel>

      <Panel title="Skills and equipment" description="Helps coordinators match you to the right animals.">
        <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-3">
          {Object.entries(RESCUER_SKILLS).map(([value, label]) => (
            <Checkbox key={value} name="skills[]" value={value} defaultChecked={p.skills.includes(value)} label={label} />
          ))}
        </div>
      </Panel>

      <div className="sticky bottom-0 -mx-4 flex justify-end border-t border-border bg-background/95 px-4 py-3 backdrop-blur sm:mx-0 sm:rounded-lg sm:border">
        <Button type="submit" loading={pending}>Save profile</Button>
      </div>
    </form>
  );
}
