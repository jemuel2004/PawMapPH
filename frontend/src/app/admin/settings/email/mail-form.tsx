"use client";

import { useRef, useState, useTransition } from "react";
import { Check, ChevronDown, ExternalLink, Send, Server, Trash2 } from "lucide-react";
import { MAIL_PROVIDERS, MAIL_SECURITY, type MailProviderId, type MailSecurity } from "@pawmap/shared/settings";
import { removeMailSettings, saveMailSettings, sendTestEmail } from "@/actions/settings";
import { FormBar } from "@/components/forms/form-bar";
import { Button } from "@/components/ui/button";
import { ConfirmDialog } from "@/components/ui/confirm-dialog";
import { Field, Input, Select } from "@/components/ui/form-controls";
import { Panel } from "@/components/ui/layout-bits";
import type { TileTone } from "@/components/ui/icon-tile";
import { useActionForm } from "@/hooks/use-action-form";
import { cn } from "@/utils";
import { toast } from "@/utils/toast";

export type SavedMail = { provider: MailProviderId | ""; host: string; port: number; security: MailSecurity; user: string; from: string; hasPassword: boolean };

const TONES: Record<MailProviderId, TileTone> = { gmail: "red", brevo: "green", sendgrid: "blue", resend: "slate", mailgun: "orange", custom: "violet" };
const provider = (id: string) => MAIL_PROVIDERS.find((p) => p.id === id) ?? MAIL_PROVIDERS[MAIL_PROVIDERS.length - 1];

/** Sends the signed-in administrator a message through the saved mail server. */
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

/**
 * Choose a mail service, sign in to it and save: the API checks the server answers and accepts
 * the sign-in before it keeps anything. The saved password is never shown again.
 */
export function MailForm({ saved, me, configured }: { saved: SavedMail; me: { email: string; canReceive: boolean }; configured: boolean }) {
  const password = useRef<HTMLInputElement>(null);
  const form = useActionForm(saveMailSettings, {
    onSuccess: () => {
      if (password.current) password.current.value = "";
    },
  });
  const start = configured ? provider(saved.provider || "custom") : MAIL_PROVIDERS[0];
  const [chosen, setChosen] = useState<MailProviderId>(start.id);
  const [host, setHost] = useState(configured ? saved.host : start.host);
  const [port, setPort] = useState(String(configured ? saved.port : start.port));
  const [security, setSecurity] = useState<MailSecurity>(configured ? saved.security : start.security);
  const [user, setUser] = useState(configured ? saved.user : start.user);
  const [details, setDetails] = useState(start.id === "custom");
  const p = provider(chosen);
  // A problem with the server fields opens them, so the message can be seen.
  const open = details || Boolean(form.errors.host || form.errors.port || form.errors.security);

  const choose = (id: MailProviderId) => {
    const next = provider(id);
    setChosen(id);
    if (id !== "custom") {
      setHost(next.host);
      setPort(String(next.port));
      setSecurity(next.security);
    }
    // Services with a fixed user name fill it in; leaving one clears it again.
    if (next.user) setUser(next.user);
    else if (MAIL_PROVIDERS.some((x) => x.user && x.user === user)) setUser("");
    setDetails(id === "custom");
  };

  return (
    <form onSubmit={form.onSubmit} noValidate className="space-y-5">
      <Panel title="Mail service" description="Pick yours and we fill in the server for you.">
        <fieldset>
          <legend className="sr-only">Mail service</legend>
          <div className="grid gap-2.5 sm:grid-cols-2 xl:grid-cols-3">
            {MAIL_PROVIDERS.map((x) => (
              <label
                key={x.id}
                className={cn(
                  "relative flex cursor-pointer items-center gap-3 rounded-xl border border-border bg-surface p-3 transition-colors duration-150 hover:border-border-strong",
                  "has-[:checked]:border-primary has-[:checked]:bg-primary-soft has-[:focus-visible]:ring-2 has-[:focus-visible]:ring-focus",
                )}
              >
                <input type="radio" name="provider" value={x.id} checked={chosen === x.id} onChange={() => choose(x.id)} className="sr-only" />
                <span className="tile size-10 rounded-xl font-display text-lg font-bold" data-tone={TONES[x.id]} aria-hidden>
                  {x.id === "custom" ? <Server className="size-5" strokeWidth={1.75} /> : x.name[0]}
                </span>
                <span className="min-w-0 flex-1">
                  <span className="block text-sm font-medium text-foreground">{x.name}</span>
                  <span className="block truncate text-xs text-muted-foreground">{x.host || "Your own server"}</span>
                </span>
                {chosen === x.id && <Check className="size-4 shrink-0 text-primary" aria-hidden />}
              </label>
            ))}
          </div>
        </fieldset>
      </Panel>

      <Panel
        title={`Sign in to ${p.id === "custom" ? "your server" : p.name}`}
        description={p.note}
        actions={
          p.help && (
            <a href={p.help} target="_blank" rel="noreferrer" className="link-grow inline-flex items-center gap-1 text-sm font-medium text-primary">
              Get it here <ExternalLink className="size-3.5" aria-hidden />
            </a>
          )
        }
      >
        <div className="grid gap-4 sm:grid-cols-2">
          <Field label={p.userLabel} htmlFor="mail-user" optional={p.id === "custom"} error={form.errors.user}>
            <Input {...form.field("user", "mail-user")} value={user} onChange={(e) => setUser(e.target.value)} autoComplete="off" spellCheck={false} />
          </Field>
          <Field label={p.passwordLabel} htmlFor="mail-password" hint={saved.hasPassword ? "Saved. Leave empty to keep it." : undefined} error={form.errors.password}>
            <Input ref={password} {...form.field("password", "mail-password")} type="password" autoComplete="new-password" placeholder={saved.hasPassword ? "••••••••••" : undefined} />
          </Field>
          <Field label="Send from" htmlFor="mail-from" hint="The address people see. Most services only send from one you've verified." error={form.errors.from} className="sm:col-span-2">
            <Input {...form.field("from", "mail-from")} type="email" defaultValue={saved.from} placeholder={chosen === "gmail" ? "you@gmail.com" : "no-reply@your-domain.ph"} />
          </Field>
        </div>

        <div className="mt-5 border-t border-border pt-4">
          <button
            type="button"
            onClick={() => setDetails(!open)}
            aria-expanded={open}
            aria-controls="mail-server"
            className="flex w-full items-center gap-2 text-left text-sm font-medium text-foreground"
          >
            <ChevronDown className={cn("size-4 text-subtle-foreground transition-transform duration-200", !open && "-rotate-90")} aria-hidden />
            Server details
            <span className="ml-auto truncate font-normal text-muted-foreground">{host ? `${host}:${port}` : "Not set"}</span>
          </button>
          {/* Hidden, not removed, so the fields are always sent. */}
          <div id="mail-server" className={cn("mt-4 grid gap-4 sm:grid-cols-[1fr_7rem_10rem]", !open && "hidden")}>
            <Field label="Server" htmlFor="mail-host" error={form.errors.host}>
              <Input {...form.field("host", "mail-host")} value={host} onChange={(e) => setHost(e.target.value)} placeholder="smtp.example.com" spellCheck={false} />
            </Field>
            <Field label="Port" htmlFor="mail-port" error={form.errors.port}>
              <Input {...form.field("port", "mail-port")} value={port} onChange={(e) => setPort(e.target.value)} type="number" inputMode="numeric" min={1} max={65535} />
            </Field>
            <Field label="Encryption" htmlFor="mail-security" error={form.errors.security}>
              <Select {...form.field("security", "mail-security")} value={security} onChange={(e) => setSecurity(e.target.value as MailSecurity)}>
                {Object.entries(MAIL_SECURITY).map(([value, label]) => <option key={value} value={value}>{label}</option>)}
              </Select>
            </Field>
            <p className="text-xs text-muted-foreground sm:col-span-3">SSL/TLS goes with port 465; STARTTLS with 587, 2525 or 2587. Some hosts block 25, 465 and 587.</p>
          </div>
        </div>
      </Panel>

      <FormBar>
        {configured && (
          <ConfirmDialog
            trigger={<Button type="button" variant="ghost" className="mr-auto text-danger-foreground"><Trash2 /> Remove</Button>}
            title="Remove the mail server?"
            description="Sign-in codes, alerts and updates stop going out until you add one again."
            confirmLabel="Remove"
            tone="danger"
            onConfirm={removeMailSettings}
          />
        )}
        {configured && <TestEmailButton to={me.email} disabled={!me.canReceive} />}
        <Button type="submit" loading={form.pending}>Check and save</Button>
      </FormBar>
    </form>
  );
}
