"use client";

import type { ActionResult } from "@pawmap/shared/action";
import { useActionForm } from "@/hooks/use-action-form";
import { LazyLocationPicker } from "@/components/map/lazy";
import { Button } from "@/components/ui/button";
import { Checkbox, Field, FieldGroup, Input, Select, Textarea } from "@/components/ui/form-controls";
import { ORG_TYPE_LABELS, PET_TYPES, SERVICE_TYPE_LABELS, SHELTER_SERVICE_LABELS, VET_OFFERING_LABELS } from "@pawmap/shared/constants";

function CheckboxGroup({ name, options, selected }: { name: string; options: Record<string, string>; selected: string[] }) {
  return (
    <div className="grid grid-cols-2 gap-2 sm:grid-cols-3">
      {Object.entries(options).map(([value, label]) => (
        <Checkbox key={value} name={`${name}[]`} value={value} defaultChecked={selected.includes(value)} label={label} />
      ))}
    </div>
  );
}

type Contact = {
  name?: string; description?: string | null; address?: string | null; latitude?: number | null; longitude?: number | null;
  phone?: string | null; email?: string | null; website?: string | null; facebook_url?: string | null; operating_hours?: string | null;
};

function ContactFields({ v, errors, field }: { v: Contact; errors: Record<string, string>; field: (n: string) => object }) {
  return (
    <>
      <FieldGroup title="Location" description="Drag the pin to the entrance. Region, province, city and barangay are filled in automatically.">
        <LazyLocationPicker defaultValue={v.latitude != null && v.longitude != null ? { lat: v.latitude, lng: v.longitude } : null} error={errors.latitude} />
        <Field label="Street address" htmlFor="address" optional>
          <Input {...field("address")} defaultValue={v.address ?? ""} />
        </Field>
      </FieldGroup>
      <FieldGroup title="Contact">
        <div className="grid gap-4 sm:grid-cols-2">
          <Field label="Phone" htmlFor="phone" optional error={errors.phone}><Input {...field("phone")} type="tel" defaultValue={v.phone ?? ""} /></Field>
          <Field label="Email" htmlFor="email" optional error={errors.email}><Input {...field("email")} type="email" defaultValue={v.email ?? ""} /></Field>
          <Field label="Website" htmlFor="website" optional error={errors.website}><Input {...field("website")} defaultValue={v.website ?? ""} /></Field>
          <Field label="Facebook page" htmlFor="facebookUrl" optional error={errors.facebookUrl}><Input {...field("facebookUrl")} defaultValue={v.facebook_url ?? ""} /></Field>
        </div>
        <Field label="Opening hours" htmlFor="operatingHours" optional>
          <Input {...field("operatingHours")} defaultValue={v.operating_hours ?? ""} placeholder="e.g. Mon–Sat 8:00 AM – 5:00 PM" />
        </Field>
      </FieldGroup>
    </>
  );
}

export type ShelterFormValues = Contact & {
  id?: string; org_type?: string; services?: string[]; animals_accepted?: string[]; capacity_total?: number | null; accepts_intake?: boolean;
};

export function ShelterForm({ values = {}, action, submitLabel = "Save shelter" }: {
  values?: ShelterFormValues;
  action: (fd: FormData) => Promise<ActionResult>;
  submitLabel?: string;
}) {
  const { onSubmit, pending, errors, field } = useActionForm(action);
  return (
    <form onSubmit={onSubmit} className="space-y-8" noValidate>
      {values.id && <input type="hidden" name="id" value={values.id} />}
      <FieldGroup title="Organization">
        <div className="grid gap-4 sm:grid-cols-[2fr_1fr]">
          <Field label="Name" htmlFor="name" required error={errors.name}><Input {...field("name")} defaultValue={values.name ?? ""} /></Field>
          <Field label="Type" htmlFor="orgType" required>
            <Select {...field("orgType")} defaultValue={values.org_type ?? "shelter"}>
              {Object.entries(ORG_TYPE_LABELS).map(([v, l]) => <option key={v} value={v}>{l}</option>)}
            </Select>
          </Field>
        </div>
        <Field label="About" htmlFor="description" optional>
          <Textarea {...field("description")} rows={4} defaultValue={values.description ?? ""} />
        </Field>
      </FieldGroup>
      <ContactFields v={values} errors={errors} field={field} />
      <FieldGroup title="Services and capacity">
        <Field label="Services offered"><CheckboxGroup name="services" options={SHELTER_SERVICE_LABELS} selected={values.services ?? []} /></Field>
        <Field label="Animals cared for"><CheckboxGroup name="animalsAccepted" options={PET_TYPES} selected={values.animals_accepted ?? []} /></Field>
        <Field label="Total capacity (animals)" htmlFor="capacityTotal" optional error={errors.capacityTotal} className="sm:max-w-xs">
          <Input {...field("capacityTotal")} type="number" min={0} defaultValue={values.capacity_total ?? ""} />
        </Field>
        <Checkbox name="acceptsIntake" defaultChecked={values.accepts_intake ?? true} label="Accepting new animals" description="Rescuers see this when choosing where to bring an animal." />
      </FieldGroup>
      <div className="flex justify-end border-t border-border pt-5">
        <Button type="submit" loading={pending}>{submitLabel}</Button>
      </div>
    </form>
  );
}

export type ServiceFormValues = Contact & {
  id?: number; service_type?: string; is_24_hours?: boolean; emergency_services?: boolean; services_offered?: string[]; is_active?: boolean;
};

export function ServiceForm({ values = {}, action }: { values?: ServiceFormValues; action: (fd: FormData) => Promise<ActionResult> }) {
  const { onSubmit, pending, errors, field } = useActionForm(action);
  return (
    <form onSubmit={onSubmit} className="space-y-8" noValidate>
      {values.id && <input type="hidden" name="id" value={values.id} />}
      <FieldGroup title="Service">
        <div className="grid gap-4 sm:grid-cols-[2fr_1fr]">
          <Field label="Name" htmlFor="name" required error={errors.name}><Input {...field("name")} defaultValue={values.name ?? ""} /></Field>
          <Field label="Type" htmlFor="serviceType" required>
            <Select {...field("serviceType")} defaultValue={values.service_type ?? "vet_clinic"}>
              {Object.entries(SERVICE_TYPE_LABELS).map(([v, l]) => <option key={v} value={v}>{l}</option>)}
            </Select>
          </Field>
        </div>
        <Field label="About" htmlFor="description" optional>
          <Textarea {...field("description")} rows={3} defaultValue={values.description ?? ""} />
        </Field>
      </FieldGroup>
      <ContactFields v={values} errors={errors} field={field} />
      <FieldGroup title="What they offer">
        <Field label="Services"><CheckboxGroup name="servicesOffered" options={VET_OFFERING_LABELS} selected={values.services_offered ?? []} /></Field>
        <div className="flex flex-col gap-3 sm:flex-row sm:gap-8">
          <Checkbox name="is24Hours" defaultChecked={values.is_24_hours ?? false} label="Open 24 hours" />
          <Checkbox name="emergency" defaultChecked={values.emergency_services ?? false} label="Handles emergencies" />
          <Checkbox name="isActive" defaultChecked={values.is_active ?? true} label="Listing is active" description="Uncheck if the business has closed." />
        </div>
      </FieldGroup>
      <div className="flex justify-end border-t border-border pt-5">
        <Button type="submit" loading={pending}>Save listing</Button>
      </div>
    </form>
  );
}
