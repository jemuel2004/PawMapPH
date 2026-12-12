import type { Metadata } from "next";
import Link from "next/link";
import { ChevronRight, KeyRound, Mail, ShieldCheck, Users } from "lucide-react";
import { formatNumber } from "@pawmap/shared/format";
import type { Settings } from "@pawmap/shared/settings";
import { SettingsHeading } from "@/components/layout/settings-nav";
import { Badge } from "@/components/ui/badge";
import { IconTile } from "@/components/ui/icon-tile";
import { api } from "@/services/api-client";
import { requireRole } from "@/services/auth";
import { SecurityForm } from "./security-form";

type Security = {
  settings: Settings;
  confirmed: boolean;
  people: { active: number; codes: number; undeliverable: number };
  mail: {
    mode: "smtp" | "preview" | "off";
    source: "environment" | "settings" | null;
    server: string | null;
    myAddressWorks: boolean;
    sent: number;
    waiting: number;
    failed: number;
    last_error: string | null;
  };
};

export const metadata: Metadata = { title: "Security settings" };

export default async function SecuritySettings() {
  const user = await requireRole("admin");
  const { settings, confirmed, people, mail } = await api<Security>("/api/admin/settings/security");
  const sending = mail.mode === "smtp";
  const share = people.active ? Math.round((people.codes / people.active) * 100) : 0;

  return (
    <div className="space-y-5">
      <SettingsHeading icon={ShieldCheck} tone="red" title="Security" description="How people sign in, and what happens after wrong passwords." />

      <div className="grid gap-3 sm:grid-cols-2">
        <Link
          href="/admin/settings/email"
          className="card-hover group flex items-center gap-3 rounded-xl border border-border bg-surface p-4 shadow-xs"
        >
          <IconTile icon={Mail} tone={sending ? "green" : "amber"} />
          <span className="min-w-0 flex-1">
            <span className="flex items-center gap-2 font-medium text-foreground">
              Email
              <Badge tone={sending ? "success" : "warning"} dot>{sending ? "Sending" : "Not sending"}</Badge>
            </span>
            <span className="mt-0.5 block truncate text-sm text-muted-foreground">
              {sending ? `Codes and alerts go out through ${mail.server}` : "Set up a mail server so codes can reach people"}
            </span>
          </span>
          <ChevronRight className="size-4 shrink-0 text-subtle-foreground transition-transform group-hover:translate-x-0.5" aria-hidden />
        </Link>

        <div className="flex items-center gap-3 rounded-xl border border-border bg-surface p-4 shadow-xs">
          <IconTile icon={people.codes ? KeyRound : Users} tone="violet" />
          <div className="min-w-0 flex-1">
            <p className="font-medium text-foreground">
              <span className="font-display tabular">{formatNumber(people.codes)}</span>
              <span className="text-muted-foreground"> of {formatNumber(people.active)} accounts</span>
            </p>
            <p className="mt-0.5 text-sm text-muted-foreground">use sign-in codes</p>
            <div className="mt-2 h-1.5 overflow-hidden rounded-full bg-surface-muted" aria-hidden>
              <div className="h-full rounded-full bg-primary" style={{ width: `${share}%` }} />
            </div>
          </div>
        </div>
      </div>

      <SecurityForm
        settings={settings}
        confirmed={confirmed}
        canRequireCodes={mail.mode !== "off" && mail.myAddressWorks}
        myEmail={user.email}
        undeliverable={people.undeliverable}
      />
    </div>
  );
}
