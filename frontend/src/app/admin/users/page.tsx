import type { Metadata } from "next";
import Link from "next/link";
import { KeyRound, UserPlus, X } from "lucide-react";
import { ExportMenu } from "@/components/data/export-menu";
import { FilterBar, FilterSelect, FilterTabs, ListProvider, Pagination, PendingRegion, SortHeader } from "@/components/data/list-controls";
import { UserStatusBadge } from "@/components/shared/status";
import { Avatar, EmptyState, PageHeader } from "@/components/ui/layout-bits";
import { buttonClass } from "@/components/ui/button";
import { Table, TD, TH, THead, TR } from "@/components/ui/table";
import { Badge } from "@/components/ui/badge";
import { requirePermission } from "@/services/auth";
import { ROLE_LABELS, USER_STATUS_LABELS, type Role } from "@pawmap/shared/constants";
import { formatDate, formatRelative } from "@pawmap/shared/format";
import { getParam, readListParams, type SearchParams } from "@pawmap/shared/list-params";
import { can, readRoleValue } from "@pawmap/shared/permissions";
import { api, qs } from "@/services/api-client";

type UserList = {
  rows: { id: string; full_name: string; email: string; role: Role; role_name: string | null; status: string; created_at: Date; last_login_at: Date | null; shelter: string | null; can_view_sensitive: boolean; avatar_url: string | null }[];
  total: number;
  counts: { role: string; n: number }[];
  /** The role the list is limited to, when the address names one (e.g. ?role=staff:4). */
  roleName: string | null;
};

export const metadata: Metadata = { title: "Users" };

export default async function AdminUsers({ searchParams }: { searchParams: Promise<SearchParams> }) {
  const user = await requirePermission("users.view");
  const sp = await searchParams;
  const p = readListParams(sp, { sorts: ["joined", "name", "login"] as const, defaultSort: "joined" });
  const { rows, total, counts, roleName } = await api<UserList>(`/api/admin/users${qs(sp)}`);
  const count = (r: string) => counts.find((c) => c.role === r)?.n ?? 0;
  const kind = readRoleValue(getParam(sp, "role"))?.role ?? "";

  return (
    <div className="animate-fade-in">
      <PageHeader
        title="Users"
        description="Everyone who can sign in. Changes are recorded in the audit log."
        actions={
          <>
            {user.role === "admin" && <Link href="/admin/users/roles" className={buttonClass("secondary", "md")}><KeyRound /> Roles and permissions</Link>}
            {can(user, "users.export") && <ExportMenu dataset="users" />}
            {can(user, "users.create") && <Link href="/admin/users/new" className={buttonClass("primary", "md")}><UserPlus /> New account</Link>}
          </>
        }
      />
      <ListProvider>
        <FilterTabs
          name="role"
          value={kind}
          className="mb-3"
          options={[
            { value: "", label: "Everyone", count: counts.reduce((s, c) => s + c.n, 0) },
            ...Object.entries(ROLE_LABELS).map(([value, label]) => ({ value, label: value === "staff" ? label : `${label}s`, count: count(value) })),
          ]}
        />
        {roleName && (
          <div className="mb-3 flex items-center gap-2 text-sm">
            <span className="text-muted-foreground">Showing people with the role</span>
            <Badge tone="neutral">{roleName}</Badge>
            <Link href={`/admin/users?role=${kind}`} className="inline-flex items-center gap-1 text-muted-foreground hover:text-foreground">
              <X className="size-3.5" aria-hidden /> Remove
            </Link>
          </div>
        )}
        <FilterBar search="Name, email or phone" filterKeys={["status"]}>
          <FilterSelect name="status" label="Status" options={Object.entries(USER_STATUS_LABELS).map(([value, label]) => ({ value, label }))} />
        </FilterBar>
        <PendingRegion className="overflow-hidden rounded-xl border border-border bg-surface">
          {rows.length === 0 ? <EmptyState title="No accounts match" /> : (
            <Table fits="md">
              <THead><tr><SortHeader field="name">Name</SortHeader><TH>Role</TH><TH>Status</TH><SortHeader field="login">Last sign-in</SortHeader><SortHeader field="joined">Joined</SortHeader></tr></THead>
              <tbody>
                {rows.map((u) => (
                  <TR key={u.id}>
                    <TD>
                      <Link href={`/admin/users/${u.id}`} className="flex items-center gap-3">
                        <Avatar name={u.full_name} src={u.avatar_url} size="sm" />
                        <span className="min-w-0">
                          <span className="block truncate font-medium hover:underline">{u.full_name}</span>
                          <span className="block truncate text-xs text-muted-foreground">{u.email}</span>
                        </span>
                      </Link>
                    </TD>
                    <TD className="whitespace-nowrap">{u.role_name ?? ROLE_LABELS[u.role]}{u.shelter && <span className="block text-xs text-muted-foreground">{u.shelter}</span>}</TD>
                    <TD><UserStatusBadge value={u.status} /></TD>
                    <TD label="Last sign-in" className="whitespace-nowrap text-muted-foreground">{u.last_login_at ? formatRelative(u.last_login_at) : "Never"}</TD>
                    <TD label="Joined" className="whitespace-nowrap text-muted-foreground">{formatDate(u.created_at)}</TD>
                  </TR>
                ))}
              </tbody>
            </Table>
          )}
          <Pagination page={p.page} pageSize={p.size} total={total} />
        </PendingRegion>
      </ListProvider>
    </div>
  );
}
