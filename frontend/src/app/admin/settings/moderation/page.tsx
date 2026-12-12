import type { Metadata } from "next";
import { UserCheck } from "lucide-react";
import { ReadOnlyNote, SettingsHeading } from "@/components/layout/settings-nav";
import { generalSettings } from "../general";
import { ModerationForm } from "../section-forms";

export const metadata: Metadata = { title: "Moderation settings" };

export default async function ModerationSettings() {
  const { settings, canEdit } = await generalSettings();
  return (
    <div className="space-y-5">
      <SettingsHeading icon={UserCheck} tone="blue" title="Moderation" description="Who can join, and what is checked before it appears." />
      {!canEdit && <ReadOnlyNote />}
      <ModerationForm settings={settings} canEdit={canEdit} />
    </div>
  );
}
