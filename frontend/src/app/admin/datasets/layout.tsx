import type { ReactNode } from "react";
import { SubNav } from "@/components/layout/sub-nav";
import { PageHeader } from "@/components/ui/layout-bits";
import { requirePermission } from "@/services/auth";

export default async function DatasetsLayout({ children }: { children: ReactNode }) {
  await requirePermission("datasets.view");
  return (
    <div className="animate-fade-in">
      <PageHeader title="Datasets" description="Where animal records come from: imports, their sources and the work done on them." className="mb-4" />
      <div className="mb-6 border-b border-border">
        <SubNav
          items={[
            { href: "/admin/datasets", label: "Import and history", exact: true },
            { href: "/admin/datasets/sources", label: "Data sources" },
            { href: "/admin/datasets/jobs", label: "Background jobs" },
          ]}
        />
      </div>
      {children}
    </div>
  );
}
