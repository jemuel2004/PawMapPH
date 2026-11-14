"use client";

import { LogOut, Monitor, Smartphone } from "lucide-react";
import { changePassword, signOutOtherDevices, updateProfile } from "@/actions/account";
import { useActionForm } from "@/hooks/use-action-form";
import { Button } from "@/components/ui/button";
import { ConfirmDialog } from "@/components/ui/confirm-dialog";
import { Checkbox, Field, Input } from "@/components/ui/form-controls";
import { Panel } from "@/components/ui/layout-bits";
import { formatRelative } from "@pawmap/shared/format";

export function ProfileForm({ fullName, email, phone, notifyEmail }: { fullName: string; email: string; phone: string; notifyEmail: boolean }) {
  const { onSubmit, pending, errors, field } = useActionForm(updateProfile);
  return (
    <form onSubmit={onSubmit} className="space-y-4" noValidate>
      <div className="grid gap-4 sm:grid-cols-2">
        <Field label="Full name" htmlFor="fullName" required error={errors.fullName}>
          <Input {...field("fullName")} defaultValue={fullName} autoComplete="name" />
        </Field>
        <Field label="Email" htmlFor="email" hint="Contact an administrator to change your email.">
          <Input id="email" value={email} disabled readOnly />
        </Field>
        <Field label="Mobile number" htmlFor="phone" optional error={errors.phone}>
          <Input {...field("phone")} defaultValue={phone} type="tel" inputMode="tel" placeholder="0917 123 4567" />
        </Field>
      </div>
      <Checkbox name="notifyEmail" defaultChecked={notifyEmail} label="Also send important updates by email" description="In-app notifications are always on. Email delivery requires the server's email settings." />
      <div className="flex justify-end">
        <Button type="submit" loading={pending}>Save changes</Button>
      </div>
    </form>
  );
}

export function PasswordForm({ mustChange }: { mustChange: boolean }) {
  const { onSubmit, pending, errors, field } = useActionForm(changePassword, { resetOnSuccess: true });
  return (
    <form onSubmit={onSubmit} className="space-y-4" noValidate>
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

function describeAgent(ua: string | null) {
  if (!ua) return "Unknown device";
  const browser = /Edg\//.test(ua) ? "Edge" : /Chrome\//.test(ua) ? "Chrome" : /Firefox\//.test(ua) ? "Firefox" : /Safari\//.test(ua) ? "Safari" : "Browser";
  const os = /Android/.test(ua) ? "Android" : /iPhone|iPad/.test(ua) ? "iOS" : /Windows/.test(ua) ? "Windows" : /Mac OS/.test(ua) ? "macOS" : /Linux/.test(ua) ? "Linux" : "";
  return [browser, os].filter(Boolean).join(" on ");
}

export function SessionsPanel({ sessions, count }: { count: number; sessions: { id: string; created_at: string; last_seen_at: string; user_agent: string | null; ip: string | null }[] }) {
  return (
    <Panel title="Where you're signed in" description={`${count} active ${count === 1 ? "session" : "sessions"}`} className="h-fit">
      <ul className="space-y-3">
        {sessions.map((s, i) => {
          const mobile = /Android|iPhone|iPad/.test(s.user_agent ?? "");
          const Icon = mobile ? Smartphone : Monitor;
          return (
            <li key={s.id} className="flex gap-3 text-sm">
              <Icon className="mt-0.5 size-4 shrink-0 text-muted-foreground" aria-hidden />
              <div className="min-w-0">
                <p className="truncate">{describeAgent(s.user_agent)}{i === 0 && <span className="ml-1.5 text-xs text-success-foreground">· most recent</span>}</p>
                <p className="text-xs text-muted-foreground">{s.ip ?? "Unknown IP"} · active {formatRelative(s.last_seen_at)}</p>
              </div>
            </li>
          );
        })}
      </ul>
      {count > 1 && (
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
