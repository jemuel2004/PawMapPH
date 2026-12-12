"use client";

import { LogOut, Monitor, Smartphone } from "lucide-react";
import { useState, useTransition, type ComponentProps, type ReactNode } from "react";
import {
  changeEmail, changePassword, confirmEmail, confirmTwoFactor, resendEmailCode, resendTwoFactorCode, signOutOtherDevices, startTwoFactor, turnOffTwoFactor,
  updateProfile,
} from "@/actions/account";
import { CodeForm } from "@/components/forms/code-form";
import { useActionForm } from "@/hooks/use-action-form";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { ConfirmDialog } from "@/components/ui/confirm-dialog";
import { Checkbox, Field, Input } from "@/components/ui/form-controls";
import { Panel } from "@/components/ui/layout-bits";
import { formatRelative } from "@pawmap/shared/format";
import type { CodeChallenge } from "@pawmap/shared/types";
import { describeDevice, isPhoneOrTablet } from "@pawmap/shared/user-agent";
import { toast } from "@/utils/toast";

export function ProfileForm({ fullName, email, phone, notifyEmail, canChangeEmail, emailsWork }: {
  fullName: string; email: string; phone: string; notifyEmail: boolean; canChangeEmail: boolean; emailsWork: boolean;
}) {
  const { onSubmit, pending, errors, field } = useActionForm(updateProfile);
  return (
    <form method="post" onSubmit={onSubmit} className="space-y-4" noValidate>
      <div className="grid gap-4 sm:grid-cols-2">
        <Field label="Full name" htmlFor="fullName" required error={errors.fullName}>
          <Input {...field("fullName")} defaultValue={fullName} autoComplete="name" />
        </Field>
        {!canChangeEmail && (
          <Field label="Email" htmlFor="email" hint="Contact an administrator to change your email.">
            <Input id="email" value={email} disabled readOnly />
          </Field>
        )}
        <Field label="Mobile number" htmlFor="phone" optional error={errors.phone}>
          <Input {...field("phone")} defaultValue={phone} type="tel" inputMode="tel" placeholder="0917 123 4567" />
        </Field>
      </div>
      <Checkbox
        name="notifyEmail"
        defaultChecked={notifyEmail}
        label="Also send my notifications by email"
        description={emailsWork ? "You always get them here in PawMap." : "This site can't send email yet, so this starts once it can."}
      />
      <div className="flex justify-end">
        <Button type="submit" loading={pending}>Save changes</Button>
      </div>
    </form>
  );
}

/**
 * Administrators change their own sign-in email here; everyone else asks an administrator.
 * Where the site can send email, the new address takes over once its code is entered.
 */
export function EmailForm({ email, pending: step }: { email: string; pending: CodeChallenge | null }) {
  const [confirming, setConfirming] = useState(step);
  const { onSubmit, pending, errors, field } = useActionForm(changeEmail, {
    resetOnSuccess: true,
    onSuccess: (result) => setConfirming(result.data?.challenge ?? null),
  });
  if (confirming) {
    return (
      <ConfirmStep challenge={confirming} label="Confirm new email" action={confirmEmail} resend={resendEmailCode} onClose={() => setConfirming(null)}>
        We sent a code to <strong className="font-medium text-foreground">{confirming.email}</strong>. Your email changes once you enter it.
      </ConfirmStep>
    );
  }
  return (
    <form method="post" onSubmit={onSubmit} className="space-y-4" noValidate>
      <div className="grid gap-4 sm:grid-cols-2">
        <Field label="New email" htmlFor="new-email" error={errors.email} hint={`Now: ${email}`}>
          <Input {...field("email", "new-email")} type="email" inputMode="email" autoComplete="email" placeholder="name@example.com" />
        </Field>
        <Field label="Current password" htmlFor="email-current" error={errors.current}>
          <Input {...field("current", "email-current")} type="password" autoComplete="current-password" />
        </Field>
      </div>
      <div className="flex justify-end">
        <Button type="submit" loading={pending}>Change email</Button>
      </div>
    </form>
  );
}

/** A code to enter before a change on this page takes effect. */
function ConfirmStep({ challenge, label, action, resend, onClose, children }: {
  challenge: CodeChallenge;
  label: string;
  action: ComponentProps<typeof CodeForm>["action"];
  resend: ComponentProps<typeof CodeForm>["resend"];
  onClose: () => void;
  children: ReactNode;
}) {
  return (
    <div className="space-y-4">
      <p className="text-sm text-muted-foreground">{children}</p>
      <CodeForm
        {...challenge}
        submitLabel={label}
        action={action}
        resend={resend}
        onSuccess={onClose}
        onFailure={(result) => {
          if (result.code === "start_again") onClose();
        }}
      />
      <Button variant="link" size="sm" onClick={onClose}>Not now</Button>
    </div>
  );
}

export type AccountSecurity = { codesOn: boolean; codesRequired: boolean; codesProblem: string | null; emailsWork: boolean; pending: CodeChallenge | null };

/** Turns the emailed second step on or off for this account. */
export function SignInCodes({ email, security }: { email: string; security: AccountSecurity }) {
  const [step, setStep] = useState(security.pending?.purpose === "two_factor" ? security.pending : null);
  const [closing, setClosing] = useState(false);
  const [starting, start] = useTransition();
  const { onSubmit, pending, errors, field } = useActionForm(turnOffTwoFactor, { onSuccess: () => setClosing(false) });

  if (step) {
    return (
      <ConfirmStep challenge={step} label="Turn on" action={confirmTwoFactor} resend={resendTwoFactorCode} onClose={() => setStep(null)}>
        Enter the code we sent to <strong className="font-medium text-foreground">{step.email}</strong>, so we know codes reach you.
      </ConfirmStep>
    );
  }
  if (closing) {
    return (
      <form method="post" onSubmit={onSubmit} className="space-y-4" noValidate>
        <Field label="Current password" htmlFor="codes-current" error={errors.current} hint="So nobody else can turn this off for you.">
          <Input {...field("current", "codes-current")} type="password" autoComplete="current-password" className="sm:max-w-sm" autoFocus />
        </Field>
        <div className="flex gap-2">
          <Button type="submit" variant="danger" loading={pending}>Turn off</Button>
          <Button variant="ghost" onClick={() => setClosing(false)}>Keep them on</Button>
        </div>
      </form>
    );
  }

  const on = security.codesOn || security.codesRequired;
  const turnOn = () =>
    start(async () => {
      const result = await startTwoFactor().catch(() => null);
      if (!result) toast.error("We couldn't reach the server. Check your connection and try again.");
      else if (result.ok) setStep(result.data ?? null);
      else toast.error(result.message);
    });
  return (
    <div className="flex flex-wrap items-center justify-between gap-x-6 gap-y-3">
      <p className="max-w-md text-sm text-muted-foreground">
        {on ? (
          <>
            <Badge tone="success" dot className="mb-1.5">On</Badge>
            <br />
            After your password, you enter a code we send to {email}.{security.codesRequired && " This site requires it for your account."}
          </>
        ) : security.codesProblem ? (
          security.codesProblem
        ) : (
          "Your password alone signs you in. With codes on, someone who learns your password still can't get in without your email."
        )}
      </p>
      {!on && !security.codesProblem && <Button onClick={turnOn} loading={starting}>Turn on</Button>}
      {security.codesOn && !security.codesRequired && <Button variant="secondary" onClick={() => setClosing(true)}>Turn off</Button>}
    </div>
  );
}

export function PasswordForm({ mustChange }: { mustChange: boolean }) {
  const { onSubmit, pending, errors, field } = useActionForm(changePassword, { resetOnSuccess: true });
  return (
    <form method="post" onSubmit={onSubmit} className="space-y-4" noValidate>
      {mustChange && (
        <p className="rounded-md bg-warning-soft px-3 py-2 text-sm text-warning-foreground">
          Your password was reset by an administrator. Please choose a new one.
        </p>
      )}
      <Field label="Current password" htmlFor="current" error={errors.current}>
        <Input {...field("current")} type="password" autoComplete="current-password" className="sm:max-w-sm" />
      </Field>
      <div className="grid gap-4 sm:grid-cols-2">
        <Field label="New password" htmlFor="password" error={errors.password} hint="At least 8 characters with letters and numbers.">
          <Input {...field("password")} type="password" autoComplete="new-password" />
        </Field>
        <Field label="Confirm new password" htmlFor="confirm" error={errors.confirm}>
          <Input {...field("confirm")} type="password" autoComplete="new-password" />
        </Field>
      </div>
      <div className="flex justify-end">
        <Button type="submit" loading={pending}>Change password</Button>
      </div>
    </form>
  );
}

export type Session = { current: boolean; last_seen_at: Date; user_agent: string | null; ip: string | null };

/** Every browser signed in to the account, this one first, so one that isn't theirs stands out. */
export function SessionsPanel({ sessions }: { sessions: Session[] }) {
  const [all, setAll] = useState(false);
  const shown = all ? sessions : sessions.slice(0, 5);
  return (
    <Panel title="Where you're signed in" description="Don't recognize one? Sign out the others, then change your password." className="h-fit">
      <ul className="space-y-3">
        {shown.map((s, i) => {
          const Icon = isPhoneOrTablet(s.user_agent) ? Smartphone : Monitor;
          return (
            <li key={i} className="flex gap-3 text-sm">
              <Icon className="mt-0.5 size-4 shrink-0 text-muted-foreground" aria-hidden />
              <div className="min-w-0">
                <p className="truncate">{describeDevice(s.user_agent)}{s.current && <span className="ml-1.5 text-xs font-medium text-success-foreground">This device</span>}</p>
                {/* "5 minutes ago" may be six by the time the browser draws it. */}
                <p className="text-xs text-muted-foreground" suppressHydrationWarning>{s.ip ?? "Unknown IP"} · active {formatRelative(s.last_seen_at)}</p>
              </div>
            </li>
          );
        })}
      </ul>
      {shown.length < sessions.length && (
        <button type="button" onClick={() => setAll(true)} className="mt-3 text-sm text-primary hover:underline">Show {sessions.length - shown.length} more</button>
      )}
      {sessions.length > 1 && (
        <div className="mt-4 border-t border-border pt-4">
          <ConfirmDialog
            trigger={<Button variant="secondary" size="sm" className="w-full"><LogOut /> Sign out other devices</Button>}
            title="Sign out of other devices?"
            description="Everywhere except this browser will need to sign in again."
            confirmLabel="Sign out others"
            onConfirm={signOutOtherDevices}
          />
        </div>
      )}
    </Panel>
  );
}
