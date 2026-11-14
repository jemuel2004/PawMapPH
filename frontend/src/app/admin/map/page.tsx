import type { Metadata } from "next";
import { requireRole } from "@/services/auth";
import { api } from "@/services/api-client";
import { AdminMap } from "./admin-map";

export const metadata: Metadata = { title: "Map management" };

export default async function AdminMapPage() {
  await requireRole("admin");
  const categories = await api<{ id: number; name: string }[]>("/api/lookups/categories");
  return (
    // Fills the screen under the top bar (4.5rem, 5.25rem from lg up: see DashboardShell); the map
    // takes whatever height the title strip leaves.
    <div className="-mx-4 -my-6 flex h-[calc(100dvh_-_4.5rem_-_env(safe-area-inset-top))] flex-col sm:-mx-6 lg:-mx-8 lg:h-[calc(100dvh_-_5.25rem_-_env(safe-area-inset-top))]">
      <div className="flex shrink-0 items-center justify-between border-b border-border bg-surface px-4 py-3 sm:px-6">
        <div>
          <h1 className="text-base font-semibold">Map management</h1>
          <p className="text-sm text-muted-foreground">Exact locations, including sensitive species. Select a record to verify, flag or move it.</p>
        </div>
      </div>
      <div className="min-h-0 flex-1">
        <AdminMap categories={categories} />
      </div>
    </div>
  );
}
