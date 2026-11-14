import type { Metadata } from "next";
import { Check, Minus } from "lucide-react";
import { PageHeader } from "@/components/ui/layout-bits";
import { Table, TD, TH, THead, TR } from "@/components/ui/table";
import { requireRole } from "@/services/auth";
import { PERMISSIONS } from "@pawmap/shared/permissions";
import { ROLE_LABELS, ROLES, type Role } from "@pawmap/shared/constants";

export const metadata: Metadata = { title: "Roles and permissions" };

export default async function RolesPage() {
  await requireRole("admin");
  return (
    <div className="animate-fade-in">
      <PageHeader
        breadcrumbs={[{ label: "Users", href: "/admin/users" }, { label: "Roles and permissions" }]}
        title="Roles and permissions"
        description="What each role can do. Permissions are checked on the server for every page and action, not just hidden in menus. Access to exact sensitive-species locations can also be granted to individual accounts."
      />
      <div className="overflow-hidden rounded-xl border border-border bg-surface">
        <Table>
          <THead>
            <tr>
              <TH>Permission</TH>
              {ROLES.map((r) => <TH key={r} className="text-center">{ROLE_LABELS[r]}</TH>)}
            </tr>
          </THead>
          <tbody>
            {Object.entries(PERMISSIONS).map(([key, p]) => (
              <TR key={key}>
                <TD>{p.label}<span className="block font-mono text-2xs text-subtle-foreground">{key}</span></TD>
                {ROLES.map((r) => (
                  <TD key={r} className="text-center">
                    {(p.roles as readonly Role[]).includes(r)
                      ? <Check className="mx-auto size-4 text-success" aria-label="Allowed" />
                      : <Minus className="mx-auto size-4 text-subtle-foreground" aria-label="Not allowed" />}
                  </TD>
                ))}
              </TR>
            ))}
          </tbody>
        </Table>
      </div>
    </div>
  );
}
