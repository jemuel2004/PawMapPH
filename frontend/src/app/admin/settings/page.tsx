import type { Metadata } from "next";
import { Building2 } from "lucide-react";
import { ReadOnlyNote, SettingsHeading } from "@/components/layout/settings-nav";
import { PhotoEditor } from "@/components/shared/photo-editor";
import { Panel } from "@/components/ui/layout-bits";
import { generalSettings } from "./general";
import { OrganizationForm } from "./section-forms";

export const metadata: Metadata = { title: "Organization settings" };

export default async function OrganizationSettings() {
  const { settings, canEdit } = await generalSettings();
  return (
    <div className="space-y-5">
      <SettingsHeading icon={Building2} tone="orange" title="Organization" description="Your name, logo and contacts, as everyone sees them." />
      {!canEdit && <ReadOnlyNote />}
      {canEdit && (
        <Panel title="Logo" description="Cropped to a circle. It replaces the PawMap mark across the site.">
          <PhotoEditor kind="logo" endpoint="/api/admin/settings/logo" currentUrl={settings["site.logo"] ? `/api/files/${settings["site.logo"]}` : null} name="PawMap PH" />
        </Panel>
      )}
      <OrganizationForm settings={settings} canEdit={canEdit} />
    </div>
  );
}
