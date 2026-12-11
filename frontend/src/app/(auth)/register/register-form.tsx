"use client";

import { ArrowRight } from "lucide-react";
import { useState } from "react";
import { registerAction } from "@/actions/auth";
import { AuthSuccess, PasswordInput, PasswordStrength } from "@/components/forms/auth-bits";
import { useActionForm } from "@/hooks/use-action-form";
import { Button } from "@/components/ui/button";
import { Checkbox, Field, Input } from "@/components/ui/form-controls";

export function RegisterForm({ next }: { next?: string }) {
  const [done, setDone] = useState(false);
  const [password, setPassword] = useState("");
  const { onSubmit, pending, errors, field } = useActionForm(registerAction, {
    // As on the sign-in form: one navigation (by the hook), replacing this page.
    replace: true,
    onSuccess: (result) => setDone(!result.redirect?.startsWith("/login")),
  });
  const passwordField = field("password");

  return (
    <>
      {done && <AuthSuccess title="Account created" text="Opening your account…" />}
      <form method="post" onSubmit={onSubmit} className="stagger mt-6 space-y-4" noValidate>
        <input type="hidden" name="next" value={next ?? ""} />
        <Field label="Full name" htmlFor="fullName" error={errors.fullName}>
          <Input {...field("fullName")} autoComplete="name" required autoFocus />
        </Field>
        <Field label="Email" htmlFor="email" error={errors.email}>
          <Input {...field("email")} type="email" autoComplete="email" inputMode="email" placeholder="you@example.com" required />
        </Field>
        <Field label="Mobile number" htmlFor="phone" optional error={errors.phone} hint="Rescuers may call this number about your reports.">
          <Input {...field("phone")} type="tel" autoComplete="tel" inputMode="tel" placeholder="0917 123 4567" />
        </Field>
        <Field label="Password" htmlFor="password" error={errors.password} hint="At least 8 characters, with letters and numbers.">
          <PasswordInput
            {...passwordField}
            onInput={(e) => {
              passwordField.onInput();
              setPassword(e.currentTarget.value);
            }}
            autoComplete="new-password"
            required
          />
          <PasswordStrength password={password} />
        </Field>
        <Field label="Confirm password" htmlFor="confirm" error={errors.confirm}>
          <PasswordInput {...field("confirm")} autoComplete="new-password" required />
        </Field>
        <div data-field="agree">
          <Checkbox
            name="agree"
            label="I agree to the privacy notice"
            description="Your contact details are shared only with the people handling your reports and applications."
          />
          {errors.agree && <p className="mt-1.5 animate-fade-up text-xs font-medium text-danger-foreground" role="alert">{errors.agree}</p>}
        </div>
        <Button type="submit" size="lg" className="group w-full" loading={pending}>
          {pending ? "Creating your account…" : <>Create account <ArrowRight className="nudge" /></>}
        </Button>
      </form>
    </>
  );
}
