import type { ReactNode } from "react";
import { SubNav } from "@/components/layout/sub-nav";
import { PageHeader } from "@/components/ui/layout-bits";
import { requirePermission } from "@/services/auth";
import { can } from "@pawmap/shared/permissions";

export default async function SettingsLayout({ children }: { children: ReactNode }) {
  const user = await requirePermission("settings.view", "backups.view");
  const settings = can(user, "settings.view");
  const tabs = [
    settings && { href: "/admin/settings", label: "General", exact: true },
    user.role === "admin" && { href: "/admin/settings/security", label: "Security" },
    settings && { href: "/admin/settings/categories", label: "Animal categories" },
    settings && { href: "/admin/settings/geography", label: "Geographic areas" },
    can(user, "backups.view") && { href: "/admin/settings/backups", label: "Backup and recovery" },
  ].filter((t) => t !== false);
  return (
    <div className="animate-fade-in">
      <PageHeader title={settings ? "Settings" : "Backup and recovery"} className="mb-4" />
      {tabs.length > 1 && <div className="mb-6 border-b border-border"><SubNav items={tabs} /></div>}
      {children}
    </div>
  );
}
