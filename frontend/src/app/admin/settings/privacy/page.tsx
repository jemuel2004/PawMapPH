import type { Metadata } from "next";
import { EyeOff } from "lucide-react";
import { ReadOnlyNote, SettingsHeading } from "@/components/layout/settings-nav";
import { generalSettings } from "../general";
import { PrivacyForm } from "../section-forms";

export const metadata: Metadata = { title: "Privacy settings" };

export default async function PrivacySettings() {
  const { settings, canEdit } = await generalSettings();
  return (
    <div className="space-y-5">
      <SettingsHeading icon={EyeOff} tone="violet" title="Privacy" description="How exactly places show on public maps." />
      {!canEdit && <ReadOnlyNote />}
      <PrivacyForm settings={settings} canEdit={canEdit} />
    </div>
  );
}
