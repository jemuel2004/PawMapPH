"use client";

import Link from "next/link";
import { useTransition } from "react";
import { Send } from "lucide-react";
import { TWO_FACTOR_POLICIES, type Settings, type TwoFactorPolicy } from "@pawmap/shared/settings";
import { saveSecuritySettings, sendTestEmail } from "@/actions/settings";
import { Button } from "@/components/ui/button";
import { Checkbox, Field, Input, Radio } from "@/components/ui/form-controls";
import { Panel } from "@/components/ui/layout-bits";
import { useActionForm } from "@/hooks/use-action-form";
import { toast } from "@/utils/toast";

const POLICY_HINTS: Record<TwoFactorPolicy, string> = {
  optional: "People turn codes on for themselves on their profile.",
  staff: "Anyone who can open this dashboard enters a code each time they sign in.",
  everyone: "Every account enters a code, including new sign-ups.",
};

export function SecurityForm({ settings: s, confirmed, canRequireCodes, myEmail, undeliverable }: {
  settings: Settings; confirmed: boolean; canRequireCodes: boolean; myEmail: string; undeliverable: number;
}) {
  const { onSubmit, pending, errors, field } = useActionForm(saveSecuritySettings);
  const current = s["security.two_factor"];
  // Requiring codes is only offered once this administrator has shown that codes reach them.
  const locked = !(canRequireCodes && confirmed) && current === "optional";

  return (
    <form onSubmit={onSubmit} className="space-y-6" noValidate>
      <Panel title="Wrong passwords" description="After too many wrong tries, signing in to that account pauses for a while on that connection. It never locks for good.">
        <div className="grid gap-4 sm:grid-cols-2">
          <Field label="Tries before a pause" htmlFor="maxAttempts" hint="3 to 10" error={errors.maxAttempts}>
            <Input {...field("maxAttempts")} type="number" inputMode="numeric" min={3} max={10} defaultValue={s["security.login_max_attempts"]} className="w-28" />
          </Field>
          <Field label="Length of the pause, in minutes" htmlFor="cooldownMinutes" hint="5 to 15" error={errors.cooldownMinutes}>
            <Input {...field("cooldownMinutes")} type="number" inputMode="numeric" min={5} max={15} defaultValue={s["security.login_cooldown_minutes"]} className="w-28" />
          </Field>
        </div>
      </Panel>

      <Panel title="Sign-in codes by email" description="A second step after the password: a 6-digit code sent to the account's email.">
        <fieldset data-field="twoFactor" className="space-y-3">
          <legend className="sr-only">Who needs a code</legend>
          {(Object.keys(TWO_FACTOR_POLICIES) as TwoFactorPolicy[]).map((value) => (
            <Radio
              key={value}
              name="twoFactor"
              value={value}
              defaultChecked={current === value}
              disabled={locked && value !== "optional"}
              label={TWO_FACTOR_POLICIES[value]}
              description={POLICY_HINTS[value]}
            />
          ))}
        </fieldset>
        {errors.twoFactor && <p className="mt-3 text-xs font-medium text-danger-foreground" role="alert">{errors.twoFactor}</p>}
        {locked && (
          <p className="mt-4 rounded-lg bg-surface-muted px-3 py-2.5 text-sm text-muted-foreground">
            {canRequireCodes ? (
              <>
                To require codes, first <Link href="/account/profile" className="text-primary hover:underline">turn them on for your own account</Link>. That proves they reach {myEmail}, so you can&apos;t
                lock yourself out.
              </>
            ) : (
              "Codes can be required once this site can send email to your address."
            )}
          </p>
        )}
        {!locked && undeliverable > 0 && (
          <p className="mt-4 rounded-lg bg-warning-soft px-3 py-2.5 text-sm text-warning-foreground">
            Accounts with a test address can&apos;t receive codes, so they couldn&apos;t sign in if codes were required. Give those people a real address first.
          </p>
        )}
      </Panel>

      <Panel title="Sign-in alerts">
        <Checkbox
          name="loginAlerts"
          defaultChecked={s["security.login_alerts"]}
          label="Email people when their account signs in"
          description="The message shows the time, the device and, where known, the place, and explains what to do if it wasn't them."
        />
      </Panel>

      <div className="flex justify-end">
        <Button type="submit" loading={pending}>Save security settings</Button>
      </div>
    </form>
  );
}

export function TestEmailButton() {
  const [pending, start] = useTransition();
  const send = () =>
    start(async () => {
      const result = await sendTestEmail().catch(() => null);
      if (!result) toast.error("We couldn't reach the server. Check your connection and try again.");
      else if (result.ok) toast.success(result.message ?? "Sent.");
      else toast.error(result.message);
    });
  return <Button variant="secondary" size="sm" className="w-full" onClick={send} loading={pending}><Send /> Send me a test email</Button>;
}
