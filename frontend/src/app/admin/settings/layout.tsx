import type { ReactNode } from "react";
import { SubNav } from "@/components/layout/sub-nav";
import { PageHeader } from "@/components/ui/layout-bits";
import { requireRole } from "@/services/auth";

export default async function SettingsLayout({ children }: { children: ReactNode }) {
  await requireRole("admin");
  return (
    <div className="animate-fade-in">
      <PageHeader title="Settings" description="System configuration, reference data and backups." className="mb-4" />
      <div className="mb-6 border-b border-border">
        <SubNav
          items={[
            { href: "/admin/settings", label: "General", exact: true },
            { href: "/admin/settings/security", label: "Security" },
            { href: "/admin/settings/categories", label: "Animal categories" },
            { href: "/admin/settings/geography", label: "Geographic areas" },
            { href: "/admin/settings/backups", label: "Backup and recovery" },
          ]}
        />
      </div>
      {children}
    </div>
  );
}
