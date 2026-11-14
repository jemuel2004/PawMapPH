import type { ReactNode } from "react";
import { SubNav } from "@/components/layout/sub-nav";
import { PageHeader } from "@/components/ui/layout-bits";
import { requireRole } from "@/services/auth";

export default async function DatasetsLayout({ children }: { children: ReactNode }) {
  await requireRole("admin");
  return (
    <div className="animate-fade-in">
      <PageHeader title="Datasets" description="Import, validate, trace and export animal records." className="mb-4" />
      <div className="mb-6 border-b border-border">
        <SubNav
          items={[
            { href: "/admin/datasets", label: "Import and history", exact: true },
            { href: "/admin/datasets/sources", label: "Data sources" },
            { href: "/admin/datasets/jobs", label: "Background jobs" },
            { href: "/admin/datasets/exports", label: "Exports" },
          ]}
        />
      </div>
      {children}
    </div>
  );
}
