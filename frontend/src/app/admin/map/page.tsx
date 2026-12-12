import type { Metadata } from "next";
import { requirePermission } from "@/services/auth";
import { can } from "@pawmap/shared/permissions";
import { api } from "@/services/api-client";
import { AdminMap } from "./admin-map";

export const metadata: Metadata = { title: "Map management" };

export default async function AdminMapPage() {
  const user = await requirePermission("records.view");
  const canVerify = can(user, "records.approve");
  const canMove = can(user, "records.edit");
  const categories = await api<{ id: number; name: string }[]>("/api/lookups/categories");
  return (
    <div data-one-screen className="flex flex-col">
      <div className="shrink-0 border-b border-border bg-surface px-4 py-2 sm:px-6 sm:py-3">
        <h1 className="text-base font-semibold">Map management</h1>
        <p className="text-sm text-muted-foreground max-sm:sr-only">
          {user.canViewSensitive ? "Exact locations, including sensitive species." : "Locations of sensitive species are approximate."} Select a record to {canVerify ? `verify${canMove ? ", flag or move" : " or flag"}` : canMove ? "move" : "open"} it.
        </p>
      </div>
      <div className="min-h-0 flex-1">
        <AdminMap
          categories={categories}
          canVerify={canVerify}
          canMove={canMove}
          may={{ report: can(user, "reporting.create"), correct: can(user, "corrections.create") }}
        />
      </div>
    </div>
  );
}
