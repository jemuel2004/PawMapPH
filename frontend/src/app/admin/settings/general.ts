import { redirect } from "next/navigation";
import { can } from "@pawmap/shared/permissions";
import type { Settings } from "@pawmap/shared/settings";
import { api } from "@/services/api-client";
import { requireUser } from "@/services/auth";

/** The system settings for a settings page. People who may not see them go to a page they can open. */
export async function generalSettings() {
  const user = await requireUser();
  if (!can(user, "settings.view")) redirect(can(user, "backups.view") ? "/admin/settings/backups" : "/admin/settings/profile");
  const { settings } = await api<{ settings: Settings }>("/api/admin/settings");
  return { user, settings, canEdit: can(user, "settings.manage") };
}
