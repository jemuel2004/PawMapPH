import type { Metadata } from "next";
import { ListChecks } from "lucide-react";
import { ReadOnlyNote, SettingsHeading } from "@/components/layout/settings-nav";
import { generalSettings } from "../general";
import { QualityForm } from "../section-forms";

export const metadata: Metadata = { title: "Data quality settings" };

export default async function DataQualitySettings() {
  const { settings, canEdit } = await generalSettings();
  return (
    <div className="space-y-5">
      <SettingsHeading icon={ListChecks} tone="green" title="Data quality" description="When two records count as the same, and how big imports can be." />
      {!canEdit && <ReadOnlyNote />}
      <QualityForm settings={settings} canEdit={canEdit} />
    </div>
  );
}
