import type { ReactNode } from "react";
import { DashboardShell } from "@/components/layout/dashboard-shell";
import { requireRole } from "@/services/auth";

export default async function ShelterLayout({ children }: { children: ReactNode }) {
  const user = await requireRole("shelter_manager");
  return (
    <DashboardShell area="shelter" user={user}>
      {children}
    </DashboardShell>
  );
}
