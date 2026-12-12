import type { Metadata } from "next";
import { CircleCheckBig, Inbox, Mail, MailWarning, TriangleAlert, type LucideIcon } from "lucide-react";
import type { MailProviderId, MailSecurity } from "@pawmap/shared/settings";
import { formatNumber } from "@pawmap/shared/format";
import { SettingsHeading } from "@/components/layout/settings-nav";
import { Badge } from "@/components/ui/badge";
import { IconTile, type TileTone } from "@/components/ui/icon-tile";
import { DescriptionList, Panel } from "@/components/ui/layout-bits";
import { api } from "@/services/api-client";
import { requireRole } from "@/services/auth";
import { MailForm, TestEmailButton } from "./mail-form";

type MailSettings = {
  mode: "smtp" | "preview" | "off";
  source: "environment" | "settings" | null;
  environment: { server: string; user: string; from: string } | null;
  saved: { provider: MailProviderId | ""; host: string; port: number; security: MailSecurity; user: string; from: string; hasPassword: boolean };
  me: { email: string; canReceive: boolean };
  activity: { sent: number; waiting: number; failed: number; last_error: string | null };
};

export const metadata: Metadata = { title: "Email settings" };

export default async function EmailSettings() {
  await requireRole("admin");
  const mail = await api<MailSettings>("/api/admin/settings/mail");
  return (
    <div className="space-y-5">
      <SettingsHeading icon={Mail} tone="blue" title="Email" description="Sign-in codes, alerts and updates go out through a mail server." />
      <MailStatus mail={mail} />
      {mail.environment ? (
        <Panel title="Mail server" description="Set in the API's environment (SMTP_HOST), so it is changed there." actions={<Badge>Environment</Badge>}>
          <DescriptionList
            items={[
              { label: "Server", value: mail.environment.server },
              { label: "User name", value: mail.environment.user || "None" },
              { label: "Send from", value: mail.environment.from || "The user name" },
            ]}
          />
          <div className="mt-5 border-t border-border pt-4">
            <TestEmailButton to={mail.me.email} disabled={!mail.me.canReceive} />
          </div>
        </Panel>
      ) : (
        <MailForm saved={mail.saved} me={mail.me} configured={mail.source === "settings"} />
      )}
    </div>
  );
}

/** Whether email is going out, and how the last week went. */
function MailStatus({ mail }: { mail: MailSettings }) {
  const { sent, waiting, failed, last_error } = mail.activity;
  const server = mail.environment?.server ?? `${mail.saved.host}:${mail.saved.port}`;
  const state: { icon: LucideIcon; tone: TileTone; title: string; text: string } =
    mail.mode === "smtp"
      ? failed > 0 && last_error
        ? { icon: TriangleAlert, tone: "amber", title: "On, with problems", text: last_error }
        : { icon: CircleCheckBig, tone: "green", title: "Email is on", text: `Sending through ${server}.` }
      : mail.mode === "preview"
        ? { icon: Inbox, tone: "amber", title: "Not sending yet", text: "Until a mail server is added, messages are saved in backend/storage/outbox." }
        : { icon: MailWarning, tone: "red", title: "Email is off", text: "Add a mail server below so codes and alerts reach people." };
  const figures = [
    { label: "Sent", value: sent },
    { label: "Waiting", value: waiting },
    { label: "Failed", value: failed },
  ];
  return (
    <section className="overflow-hidden rounded-xl border border-border bg-surface shadow-xs" aria-label="Email status">
      <div className="flex items-center gap-4 px-5 py-4">
        <IconTile icon={state.icon} tone={state.tone} size="lg" />
        <div className="min-w-0 flex-1">
          <p className="font-semibold text-foreground">{state.title}</p>
          <p className="mt-0.5 text-sm text-muted-foreground">{state.text}</p>
        </div>
      </div>
      <p className="border-t border-border bg-surface-muted/60 px-5 pt-3 text-2xs font-semibold uppercase tracking-[0.12em] text-subtle-foreground">Last 7 days</p>
      <dl className="grid grid-cols-3 divide-x divide-border bg-surface-muted/60 pb-1">
        {figures.map((f) => (
          <div key={f.label} className="px-5 py-2">
            <dt className="text-xs text-muted-foreground">{f.label}</dt>
            <dd className="font-display tabular mt-0.5 text-xl font-semibold text-foreground">{formatNumber(f.value)}</dd>
          </div>
        ))}
      </dl>
    </section>
  );
}
