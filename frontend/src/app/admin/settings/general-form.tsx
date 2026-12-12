"use client";

import { saveSystemSettings } from "@/actions/settings";
import { FormBar } from "@/components/forms/form-bar";
import { useActionForm } from "@/hooks/use-action-form";
import { Button } from "@/components/ui/button";
import { Checkbox, Field, Input } from "@/components/ui/form-controls";
import { Panel } from "@/components/ui/layout-bits";
import type { Settings } from "@pawmap/shared/settings";

export function GeneralForm({ settings: s, canEdit }: { settings: Settings; canEdit: boolean }) {
  const { onSubmit, pending, errors, field } = useActionForm(saveSystemSettings);
  const num = (name: string, value: number, unit: string, min: number, max: number) => (
    <div className="flex items-center gap-2">
      <Input {...field(name)} type="number" inputMode="numeric" min={min} max={max} step={1} defaultValue={value} className="w-28" />
      <span className="text-sm text-muted-foreground">{unit}</span>
    </div>
  );
  return (
    <form onSubmit={onSubmit} noValidate>
      <fieldset disabled={!canEdit} className="space-y-6">
        <Panel title="Organization" description="Shown in the site footer, sign-in help and printed reports.">
          <div className="grid gap-4 sm:grid-cols-2">
            <Field label="Site name" htmlFor="siteName" error={errors.siteName}><Input {...field("siteName")} defaultValue={s["site.name"]} maxLength={60} /></Field>
            <Field label="Contact email" htmlFor="contactEmail" error={errors.contactEmail}><Input {...field("contactEmail")} type="email" defaultValue={s["site.contact_email"]} /></Field>
            <Field label="Rescue hotline" htmlFor="hotline" optional hint="Leave empty if you don't run a phone line." error={errors.hotline}><Input {...field("hotline")} type="tel" defaultValue={s["site.hotline"]} maxLength={40} /></Field>
          </div>
        </Panel>

        <Panel title="Accounts and moderation">
          <div className="space-y-4">
            <Checkbox name="registrationOpen" defaultChecked={s["registration.open"]} label="Anyone can create an account" description="When off, only your team can add people." />
            <Checkbox name="rescueAutoApprove" defaultChecked={s["rescue.auto_approve"]} label="Approve rescue reports automatically" description="Reports go straight to the assignment queue. Leave off to review each one first." />
            <Checkbox name="lostFoundReview" defaultChecked={s["lostfound.require_review"]} label="Review lost and found posts before they appear" />
          </div>
        </Panel>

        <Panel title="Privacy" description="How precisely locations appear to the public. Administrators and approved researchers always see exact positions.">
          <div className="grid gap-4 sm:grid-cols-2">
            <Field label="Sensitive species" htmlFor="sensitiveGridKm" hint="Records are snapped to a grid of this size so poachers can't find them." error={errors.sensitiveGridKm}>
              {num("sensitiveGridKm", s["privacy.sensitive_grid_km"], "km grid", 1, 50)}
            </Field>
            <Field label="Rescue and lost pet pins" htmlFor="publicPrecisionM" hint="Pins are rounded so reporters' homes aren't exposed." error={errors.publicPrecisionM}>
              {num("publicPrecisionM", s["privacy.public_location_precision_m"], "metres", 50, 5000)}
            </Field>
          </div>
        </Panel>

        <Panel title="Duplicate detection" description="Used by imports, duplicate scans and new rescue reports.">
          <div className="grid gap-4 sm:grid-cols-2">
            <Field label="Animal records: within" htmlFor="obsRadius" error={errors.obsRadius}>{num("obsRadius", s["duplicates.observation_radius_m"], "metres", 1, 5000)}</Field>
            <Field label="and within" htmlFor="obsDays" hint="0 means the same day." error={errors.obsDays}>{num("obsDays", s["duplicates.observation_days"], "days", 0, 30)}</Field>
            <Field label="Rescue reports: within" htmlFor="rescueRadius" error={errors.rescueRadius}>{num("rescueRadius", s["duplicates.rescue_radius_m"], "metres", 10, 10000)}</Field>
            <Field label="and within" htmlFor="rescueHours" error={errors.rescueHours}>{num("rescueHours", s["duplicates.rescue_hours"], "hours", 1, 720)}</Field>
          </div>
        </Panel>

        <Panel title="Imports">
          <Field label="Largest file accepted" htmlFor="importMaxMb" hint="Larger datasets can be split into parts; re-importing the same records updates them." error={errors.importMaxMb}>
            {num("importMaxMb", s["imports.max_file_mb"], "MB", 1, 2000)}
          </Field>
        </Panel>

        {canEdit && (
          <FormBar>
            <Button type="submit" loading={pending}>Save settings</Button>
          </FormBar>
        )}
      </fieldset>
    </form>
  );
}
