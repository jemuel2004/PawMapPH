import type { ReactNode } from "react";
import { DashboardShell } from "@/components/layout/dashboard-shell";
import { requireRole } from "@/services/auth";

export default async function RescuerLayout({ children }: { children: ReactNode }) {
  const user = await requireRole("rescuer");
  return (
    <DashboardShell area="rescuer" user={user}>
      {children}
    </DashboardShell>
  );
}
