"use client";

import type { ReactNode } from "react";
import { saveSystemSettings } from "@/actions/settings";
import { FormBar } from "@/components/forms/form-bar";
import { useActionForm } from "@/hooks/use-action-form";
import { Button } from "@/components/ui/button";
import { Checkbox, Field, Input } from "@/components/ui/form-controls";
import { Panel } from "@/components/ui/layout-bits";
import type { Settings } from "@pawmap/shared/settings";

type Form = ReturnType<typeof useActionForm<undefined>>;

/** One settings page's form. It names its section, so saving leaves the other pages' settings alone. */
function SectionForm({ section, canEdit, children }: { section: string; canEdit: boolean; children: (form: Form) => ReactNode }) {
  const form = useActionForm(saveSystemSettings);
  return (
    <form onSubmit={form.onSubmit} noValidate>
      <input type="hidden" name="section" value={section} />
      <fieldset disabled={!canEdit} className="space-y-5">
        {children(form)}
        {canEdit && (
          <FormBar>
            <Button type="submit" loading={form.pending}>Save settings</Button>
          </FormBar>
        )}
      </fieldset>
    </form>
  );
}

function NumberField({ form, name, value, unit, min, max }: { form: Form; name: string; value: number; unit: string; min: number; max: number }) {
  return (
    <div className="flex items-center gap-2">
      <Input {...form.field(name)} type="number" inputMode="numeric" min={min} max={max} step={1} defaultValue={value} className="w-28" />
      <span className="text-sm text-muted-foreground">{unit}</span>
    </div>
  );
}

export function OrganizationForm({ settings: s, canEdit }: { settings: Settings; canEdit: boolean }) {
  return (
    <SectionForm section="organization" canEdit={canEdit}>
      {({ field, errors }) => (
        <Panel title="Name and contacts" description="Shown in the footer, sign-in help and printed reports.">
          <div className="grid gap-4 sm:grid-cols-2">
            <Field label="Site name" htmlFor="siteName" error={errors.siteName}><Input {...field("siteName")} defaultValue={s["site.name"]} maxLength={60} /></Field>
            <Field label="Contact email" htmlFor="contactEmail" error={errors.contactEmail}><Input {...field("contactEmail")} type="email" defaultValue={s["site.contact_email"]} /></Field>
            <Field label="Rescue hotline" htmlFor="hotline" optional hint="Leave empty if there's no phone line." error={errors.hotline}><Input {...field("hotline")} type="tel" defaultValue={s["site.hotline"]} maxLength={40} /></Field>
          </div>
        </Panel>
      )}
    </SectionForm>
  );
}

export function ModerationForm({ settings: s, canEdit }: { settings: Settings; canEdit: boolean }) {
  return (
    <SectionForm section="moderation" canEdit={canEdit}>
      {() => (
        <Panel title="Accounts and reviews">
          <div className="space-y-4">
            <Checkbox name="registrationOpen" defaultChecked={s["registration.open"]} label="Anyone can create an account" description="When off, only your team can add people." />
            <Checkbox name="rescueAutoApprove" defaultChecked={s["rescue.auto_approve"]} label="Approve rescue reports automatically" description="Reports go straight to the assignment queue." />
            <Checkbox name="lostFoundReview" defaultChecked={s["lostfound.require_review"]} label="Review lost and found posts before they appear" />
          </div>
        </Panel>
      )}
    </SectionForm>
  );
}

export function PrivacyForm({ settings: s, canEdit }: { settings: Settings; canEdit: boolean }) {
  return (
    <SectionForm section="privacy" canEdit={canEdit}>
      {(form) => (
        <Panel title="Public locations" description="Administrators and approved researchers always see exact positions.">
          <div className="grid gap-4 sm:grid-cols-2">
            <Field label="Sensitive species" htmlFor="sensitiveGridKm" hint="Snapped to a grid so poachers can't find them." error={form.errors.sensitiveGridKm}>
              <NumberField form={form} name="sensitiveGridKm" value={s["privacy.sensitive_grid_km"]} unit="km grid" min={1} max={50} />
            </Field>
            <Field label="Rescue and lost pet pins" htmlFor="publicPrecisionM" hint="Rounded so reporters' homes stay private." error={form.errors.publicPrecisionM}>
              <NumberField form={form} name="publicPrecisionM" value={s["privacy.public_location_precision_m"]} unit="metres" min={50} max={5000} />
            </Field>
          </div>
        </Panel>
      )}
    </SectionForm>
  );
}

export function QualityForm({ settings: s, canEdit }: { settings: Settings; canEdit: boolean }) {
  return (
    <SectionForm section="quality" canEdit={canEdit}>
      {(form) => (
        <>
          <Panel title="Duplicate detection" description="Used by imports, duplicate scans and new rescue reports.">
            <div className="grid gap-4 sm:grid-cols-2">
              <Field label="Animal records: within" htmlFor="obsRadius" error={form.errors.obsRadius}>
                <NumberField form={form} name="obsRadius" value={s["duplicates.observation_radius_m"]} unit="metres" min={1} max={5000} />
              </Field>
              <Field label="and within" htmlFor="obsDays" hint="0 means the same day." error={form.errors.obsDays}>
                <NumberField form={form} name="obsDays" value={s["duplicates.observation_days"]} unit="days" min={0} max={30} />
              </Field>
              <Field label="Rescue reports: within" htmlFor="rescueRadius" error={form.errors.rescueRadius}>
                <NumberField form={form} name="rescueRadius" value={s["duplicates.rescue_radius_m"]} unit="metres" min={10} max={10000} />
              </Field>
              <Field label="and within" htmlFor="rescueHours" error={form.errors.rescueHours}>
                <NumberField form={form} name="rescueHours" value={s["duplicates.rescue_hours"]} unit="hours" min={1} max={720} />
              </Field>
            </div>
          </Panel>
          <Panel title="Imports">
            <Field label="Largest file accepted" htmlFor="importMaxMb" hint="Split bigger datasets into parts." error={form.errors.importMaxMb}>
              <NumberField form={form} name="importMaxMb" value={s["imports.max_file_mb"]} unit="MB" min={1} max={2000} />
            </Field>
          </Panel>
        </>
      )}
    </SectionForm>
  );
}
