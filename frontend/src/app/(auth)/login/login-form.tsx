"use client";

import { ArrowRight } from "lucide-react";
import { useRef, useState } from "react";
import { loginAction } from "@/actions/auth";
import { AuthSuccess, CooldownNotice, PasswordInput } from "@/components/forms/auth-bits";
import { useActionForm } from "@/hooks/use-action-form";
import { useCountdown } from "@/hooks/use-countdown";
import { Button } from "@/components/ui/button";
import { Field, Input } from "@/components/ui/form-controls";
import { Popover, PopoverContent, PopoverTrigger } from "@/components/ui/menu";

const DEMO_ACCOUNTS = [
  { label: "Administrator", email: "admin@pawmap.test" },
  { label: "Rescuer", email: "rescuer@pawmap.test" },
  { label: "Shelter manager", email: "shelter@pawmap.test" },
  { label: "Client", email: "client@pawmap.test" },
];

export function LoginForm({ next, demo, supportEmail }: { next?: string; demo: boolean; supportEmail: string }) {
  const [done, setDone] = useState(false);
  const [paused, startPause] = useCountdown();
  const formRef = useRef<HTMLFormElement>(null);
  const { onSubmit, pending, errors, field } = useActionForm(loginAction, {
    // The check mark shows while the next page loads. The hook makes the one navigation, to the
    // API's redirect, replacing this page so Back doesn't return to the sign-in form. No refresh is
    // needed: setting the session cookie already clears the router's cached pages.
    replace: true,
    // Accounts with sign-in codes go on to the code page, so they aren't signed in yet.
    onSuccess: (result) => setDone(result.redirect !== "/login/verify"),
    onFailure: (result) => {
      if (result.code !== "cooldown" || !result.retryAfter) return false;
      startPause(result.retryAfter);
      return true;
    },
  });

  const emailField = field("email");

  const fillDemo = (email: string) => {
    const form = formRef.current;
    if (!form) return;
    (form.elements.namedItem("email") as HTMLInputElement).value = email;
    (form.elements.namedItem("password") as HTMLInputElement).value = "PawMap#2026";
    form.requestSubmit();
  };

  return (
    <>
      {done && <AuthSuccess title="You're signed in" text="Opening your page…" />}
      {/* Fields arrive one after another (.stagger). A refused field shakes once (form-controls.tsx). */}
      <form ref={formRef} method="post" onSubmit={onSubmit} className="stagger mt-6 space-y-4" noValidate>
        <input type="hidden" name="next" value={next ?? ""} />
        <Field label="Email" htmlFor="email" error={errors.email}>
          <Input
            {...emailField}
            onInput={() => {
              emailField.onInput();
              // The pause belongs to the address that was tried, so another one can be used right away.
              startPause(0);
            }}
            type="email"
            autoComplete="email"
            inputMode="email"
            placeholder="you@example.com"
            required
            autoFocus
          />
        </Field>
        <Field label="Password" htmlFor="password" error={errors.password}>
          <PasswordInput {...field("password")} autoComplete="current-password" required />
        </Field>
        <div className="flex justify-end">
          <Popover>
            <PopoverTrigger className="link-grow text-sm text-primary">Forgot your password?</PopoverTrigger>
            <PopoverContent align="end" className="w-72 text-sm">
              <p className="font-medium">Resetting your password</p>
              <p className="mt-1 text-muted-foreground">
                An administrator can issue a temporary password after confirming your identity. Email{" "}
                <a href={`mailto:${supportEmail}`} className="text-primary hover:underline">{supportEmail}</a> from the address on your account.
              </p>
            </PopoverContent>
          </Popover>
        </div>
        {paused > 0 && <CooldownNotice seconds={paused} />}
        <Button type="submit" size="lg" className="group w-full" loading={pending} disabled={paused > 0}>
          {pending ? "Signing in…" : <>Sign in <ArrowRight className="nudge" /></>}
        </Button>
      </form>
      {demo && (
        <div className="mt-6 rounded-xl border border-dashed border-border-strong p-3">
          <p className="text-xs font-medium text-muted-foreground">Demo accounts</p>
          <div className="mt-2 grid grid-cols-2 gap-1.5">
            {DEMO_ACCOUNTS.map((a) => (
              <button
                key={a.email}
                type="button"
                disabled={pending}
                onClick={() => fillDemo(a.email)}
                className="rounded-lg border border-border px-2.5 py-2 text-left text-xs transition-colors duration-150 hover:border-border-strong hover:bg-surface-muted disabled:opacity-50"
              >
                <span className="block font-medium">{a.label}</span>
                <span className="block truncate text-subtle-foreground">{a.email}</span>
              </button>
            ))}
          </div>
        </div>
      )}
    </>
  );
}
