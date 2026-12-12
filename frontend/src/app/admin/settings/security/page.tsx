import type { Metadata } from "next";
import Link from "next/link";
import { formatNumber } from "@pawmap/shared/format";
import type { Settings } from "@pawmap/shared/settings";
import { pluralize } from "@pawmap/shared/text";
import { Badge } from "@/components/ui/badge";
import { DescriptionList, Panel } from "@/components/ui/layout-bits";
import { api } from "@/services/api-client";
import { requireRole } from "@/services/auth";
import { SecurityForm, TestEmailButton } from "./security-form";

type Security = {
  settings: Settings;
  confirmed: boolean;
  people: { active: number; codes: number; undeliverable: number };
  mail: {
    mode: "smtp" | "preview" | "off";
    server: string | null;
    myAddressWorks: boolean;
    sent: number;
    waiting: number;
    failed: number;
    last_error: string | null;
  };
};

export const metadata: Metadata = { title: "Security settings" };

const MAIL = {
  smtp: { tone: "success", label: "Sending", text: "Codes and alerts are sent through your mail server." },
  preview: { tone: "warning", label: "Not sending", text: "No mail server is set. While developing, messages are saved in backend/storage/outbox instead of being sent." },
  off: { tone: "warning", label: "Not sending", text: "No mail server is set, so sign-in codes and alerts can't reach anyone." },
} as const;

export default async function SecuritySettings() {
  const user = await requireRole("admin");
  const { settings, confirmed, people, mail } = await api<Security>("/api/admin/settings/security");
  const status = MAIL[mail.mode];

  return (
    <div className="grid max-w-5xl items-start gap-6 lg:grid-cols-[1fr_20rem]">
      <SecurityForm settings={settings} confirmed={confirmed} canRequireCodes={mail.mode !== "off" && mail.myAddressWorks} myEmail={user.email} undeliverable={people.undeliverable} />

      <Panel title="Email" actions={<Badge tone={status.tone} dot>{status.label}</Badge>}>
        <p className="text-sm text-muted-foreground">{status.text}</p>
        {mail.mode !== "smtp" && (
          <p className="mt-2 text-sm text-muted-foreground">
            Add <code className="rounded bg-surface-muted px-1">SMTP_HOST</code>, <code className="rounded bg-surface-muted px-1">SMTP_USER</code> and{" "}
            <code className="rounded bg-surface-muted px-1">SMTP_PASS</code> to the API&apos;s settings file and restart it. The README explains how.
          </p>
        )}
        <DescriptionList
          columns={1}
          className="mt-4 gap-y-3 border-t border-border pt-4"
          items={[
            ...(mail.server ? [{ label: "Mail server", value: mail.server }] : []),
            { label: "Last 7 days", value: `${formatNumber(mail.sent)} sent, ${formatNumber(mail.waiting)} waiting, ${formatNumber(mail.failed)} failed` },
            ...(mail.last_error ? [{ label: "Latest problem", value: mail.last_error }] : []),
            { label: "Accounts with sign-in codes", value: `${formatNumber(people.codes)} of ${formatNumber(people.active)}` },
          ]}
        />
        <div className="mt-4 border-t border-border pt-4">
          {mail.myAddressWorks ? (
            <TestEmailButton />
          ) : (
            <p className="text-sm text-muted-foreground">
              Your own address, {user.email}, can&apos;t receive email. <Link href="/account/profile" className="text-primary hover:underline">Change it on your profile</Link> first.
            </p>
          )}
        </div>
        {people.undeliverable > 0 && (
          <p className="mt-3 text-xs text-muted-foreground">
            {pluralize(people.undeliverable, "account")} {people.undeliverable === 1 ? "uses" : "use"} a test address (such as name@pawmap.test) that can never receive email.
          </p>
        )}
      </Panel>
    </div>
  );
}
