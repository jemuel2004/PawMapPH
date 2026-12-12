import type { Metadata } from "next";
import { redirect } from "next/navigation";
import { requirePermission } from "@/services/auth";
import { can } from "@pawmap/shared/permissions";
import { formatRelative } from "@pawmap/shared/format";
import { GeneralForm } from "./general-form";
import { Panel } from "@/components/ui/layout-bits";
import { PhotoEditor } from "@/components/shared/photo-editor";
import { api } from "@/services/api-client";
import { type Settings } from "@pawmap/shared/settings";

type General = {
  settings: Settings;
  last: { updated_at: Date; full_name: string | null } | undefined;
};

export const metadata: Metadata = { title: "Settings" };

export default async function GeneralSettings() {
  const user = await requirePermission("settings.view", "backups.view");
  // The menu's Settings link also serves people who only look after backups.
  if (!can(user, "settings.view")) redirect("/admin/settings/backups");
  const canEdit = can(user, "settings.manage");
  const { settings, last } = await api<General>("/api/admin/settings");
  return (
    <div className="max-w-3xl">
      {last && <p className="mb-4 text-sm text-muted-foreground">Last changed {formatRelative(last.updated_at)}{last.full_name ? ` by ${last.full_name}` : ""}.</p>}
      {!canEdit && <p className="mb-4 rounded-lg bg-surface-muted px-4 py-3 text-sm text-muted-foreground">You can see these settings, but your role doesn&apos;t include changing them.</p>}
      {canEdit && (
        <Panel title="Logo" description="Your organization's logo, cropped to a circle. It replaces the PawMap mark in the header, footer, sign-in pages and dashboards." className="mb-6">
          <PhotoEditor kind="logo" endpoint="/api/admin/settings/logo" currentUrl={settings["site.logo"] ? `/api/files/${settings["site.logo"]}` : null} name="PawMap PH" />
        </Panel>
      )}
      <GeneralForm settings={settings} canEdit={canEdit} />
    </div>
  );
}
