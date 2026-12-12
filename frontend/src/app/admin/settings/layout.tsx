import type { ReactNode } from "react";
import {
  Building2, DatabaseBackup, EyeOff, KeyRound, Layers, ListChecks, Mail, MapPinned, ShieldCheck, UserCheck, UserRound,
} from "lucide-react";
import { SettingsNav, type SettingsGroup, type SettingsItem } from "@/components/layout/settings-nav";
import { PageHeader } from "@/components/ui/layout-bits";
import { requireUser } from "@/services/auth";
import { can } from "@pawmap/shared/permissions";

export default async function SettingsLayout({ children }: { children: ReactNode }) {
  const user = await requireUser();
  const settings = can(user, "settings.view");
  const admin = user.role === "admin";
  const only = (allowed: boolean, item: SettingsItem) => (allowed ? [item] : []);

  const groups = ([
    {
      label: "Account",
      items: [
        { href: "/admin/settings/profile", label: "My profile", description: "Photo, name and email", icon: UserRound, tone: "teal" },
        { href: "/admin/settings/password", label: "Password & sign-in", description: "Codes and devices", icon: KeyRound, tone: "amber" },
      ],
    },
    {
      label: "System",
      items: [
        ...only(settings, { href: "/admin/settings", exact: true, label: "Organization", description: "Logo, name and contacts", icon: Building2, tone: "orange" }),
        ...only(settings, { href: "/admin/settings/moderation", label: "Moderation", description: "Sign-ups and reviews", icon: UserCheck, tone: "blue" }),
        ...only(settings, { href: "/admin/settings/privacy", label: "Privacy", description: "How exact public maps are", icon: EyeOff, tone: "violet" }),
        ...only(settings, { href: "/admin/settings/data-quality", label: "Data quality", description: "Duplicates and imports", icon: ListChecks, tone: "green" }),
        ...only(settings, { href: "/admin/settings/categories", label: "Animal categories", description: "Groups on the map", icon: Layers, tone: "pink" }),
        ...only(settings, { href: "/admin/settings/geography", label: "Geographic areas", description: "Regions and boundaries", icon: MapPinned, tone: "teal" }),
      ],
    },
    {
      label: "Administration",
      items: [
        ...only(admin, { href: "/admin/settings/email", label: "Email", description: "Gmail for codes and alerts", icon: Mail, tone: "blue" }),
        ...only(admin, { href: "/admin/settings/security", label: "Security", description: "Sign-in protection", icon: ShieldCheck, tone: "red" }),
        ...only(can(user, "backups.view"), { href: "/admin/settings/backups", label: "Backups", description: "Backup and recovery", icon: DatabaseBackup, tone: "slate" }),
      ],
    },
  ] satisfies SettingsGroup[]).filter((g) => g.items.length > 0);

  return (
    <div className="animate-fade-in">
      <PageHeader title="Settings" description="Your account, and how PawMap PH works for everyone." className="mb-5" />
      <div className="grid items-start gap-5 lg:grid-cols-[18rem_minmax(0,1fr)] lg:gap-7">
        <SettingsNav groups={groups} />
        <div className="min-w-0">{children}</div>
      </div>
    </div>
  );
}
