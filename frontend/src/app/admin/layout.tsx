import type { ReactNode } from "react";
import { DashboardShell } from "@/components/layout/dashboard-shell";
import { requireRole } from "@/services/auth";

export default async function AdminLayout({ children }: { children: ReactNode }) {
  const user = await requireRole("admin", "staff");
  return (
    <DashboardShell area="admin" user={user}>
      {children}
    </DashboardShell>
  );
}
