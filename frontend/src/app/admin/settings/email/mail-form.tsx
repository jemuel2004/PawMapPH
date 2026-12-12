"use client";

import { useRef, useTransition } from "react";
import { ExternalLink, Send, Unplug } from "lucide-react";
import { removeMailSettings, saveMailSettings, sendTestEmail } from "@/actions/settings";
import { FormBar } from "@/components/forms/form-bar";
import { Button } from "@/components/ui/button";
import { ConfirmDialog } from "@/components/ui/confirm-dialog";
import { Field, Input } from "@/components/ui/form-controls";
import { Panel } from "@/components/ui/layout-bits";
import { useActionForm } from "@/hooks/use-action-form";
import { toast } from "@/utils/toast";

/** Sends the signed-in administrator a message the way every other email goes. */
export function TestEmailButton({ to, disabled }: { to: string; disabled?: boolean }) {
  const [pending, start] = useTransition();
  const send = () =>
    start(async () => {
      const result = await sendTestEmail().catch(() => null);
      if (!result) toast.error("We couldn't reach the server. Check your connection and try again.");
      else if (result.ok) toast.success(result.message ?? "Sent.");
      else toast.error(result.message);
    });
  return (
    <Button type="button" variant="secondary" onClick={send} loading={pending} disabled={disabled} title={disabled ? `${to} can't receive email` : `Sends a message to ${to}`}>
      <Send /> Send test email
    </Button>
  );
}

const STEPS = [
  { title: "Turn on 2-Step Verification", href: "https://myaccount.google.com/signinoptions/twosv" },
  { title: "Create an app password", href: "https://myaccount.google.com/apppasswords" },
  { title: "Paste it below and connect", href: null },
];

/**
 * Connects the Gmail account that sends sign-in codes and alerts: its address, and an app password
 * Google makes for PawMap. Gmail checks both before anything is saved; the password is never shown again.
 */
export function GmailForm({ gmail, hasPassword }: { gmail: string; hasPassword: boolean }) {
  const password = useRef<HTMLInputElement>(null);
  const form = useActionForm(saveMailSettings, {
    onSuccess: () => {
      if (password.current) password.current.value = "";
    },
  });
  const connected = Boolean(gmail);

  return (
    <form onSubmit={form.onSubmit} noValidate className="space-y-5">
      <Panel title={connected ? "Gmail account" : "Connect Gmail"}>
        {!connected && (
          <ol className="mb-5 grid gap-2.5 sm:grid-cols-3">
            {STEPS.map((step, i) => (
              <li key={step.title} className="flex items-center gap-3 rounded-xl border border-border bg-surface-muted/60 px-3 py-2.5">
                <span className="tile size-7 shrink-0 rounded-full text-xs font-bold" data-tone="red" aria-hidden>{i + 1}</span>
                {step.href ? (
                  <a href={step.href} target="_blank" rel="noreferrer" className="group min-w-0 flex-1 text-sm font-medium text-foreground hover:text-primary">
                    {step.title} <ExternalLink className="inline size-3.5 text-subtle-foreground group-hover:text-primary" aria-hidden />
                  </a>
                ) : (
                  <span className="min-w-0 flex-1 text-sm font-medium text-foreground">{step.title}</span>
                )}
              </li>
            ))}
          </ol>
        )}
        <div className="grid gap-4 sm:grid-cols-2">
          <Field label="Gmail address" htmlFor="mail-gmail" hint="The emails come from this address." error={form.errors.gmail}>
            <Input {...form.field("gmail", "mail-gmail")} type="email" inputMode="email" autoComplete="off" spellCheck={false} defaultValue={gmail} placeholder="yourname@gmail.com" />
          </Field>
          <Field
            label="App password"
            htmlFor="mail-password"
            hint={hasPassword ? "Saved. Leave empty to keep it." : "16 letters from Google, not your Gmail password."}
            error={form.errors.password}
          >
            <Input
              ref={password}
              {...form.field("password", "mail-password")}
              type="password"
              autoComplete="new-password"
              spellCheck={false}
              placeholder={hasPassword ? "••••••••••••••••" : "abcd efgh ijkl mnop"}
            />
          </Field>
        </div>
      </Panel>

      <FormBar>
        {connected && (
          <ConfirmDialog
            trigger={<Button type="button" variant="ghost" className="mr-auto text-danger-foreground"><Unplug /> Disconnect</Button>}
            title="Disconnect Gmail?"
            description="Sign-in codes, alerts and updates stop going out until you connect an account again."
            confirmLabel="Disconnect"
            tone="danger"
            onConfirm={removeMailSettings}
          />
        )}
        <Button type="submit" loading={form.pending}>{connected ? "Save" : "Connect Gmail"}</Button>
      </FormBar>
    </form>
  );
}
