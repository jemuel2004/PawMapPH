import type { Metadata } from "next";
import Link from "next/link";
import { Download, KeyRound, UserPlus } from "lucide-react";
import { FilterBar, FilterSelect, FilterTabs, ListProvider, Pagination, PendingRegion, SearchInput, SortHeader } from "@/components/data/list-controls";
import { UserStatusBadge } from "@/components/shared/status";
import { Avatar, EmptyState, PageHeader } from "@/components/ui/layout-bits";
import { buttonClass } from "@/components/ui/button";
import { Table, TD, TH, THead, TR } from "@/components/ui/table";
import { requireRole } from "@/services/auth";
import { ROLE_LABELS, USER_STATUS_LABELS } from "@pawmap/shared/constants";
import { formatDate, formatRelative } from "@pawmap/shared/format";
import { readListParams, type SearchParams } from "@pawmap/shared/list-params";
import { labelOf } from "@/utils";
import { api, qs } from "@/services/api-client";

type UserList = {
  rows: { id: string; full_name: string; email: string; role: string; status: string; created_at: Date; last_login_at: Date | null; shelter: string | null; can_view_sensitive: boolean; avatar_url: string | null }[];
  total: number;
  counts: { role: string; n: number }[];
};

export const metadata: Metadata = { title: "Users" };

export default async function AdminUsers({ searchParams }: { searchParams: Promise<SearchParams> }) {
  await requireRole("admin");
  const sp = await searchParams;
  const p = readListParams(sp, { sorts: ["joined", "name", "login"] as const, defaultSort: "joined" });
  const { rows, total, counts } = await api<UserList>(`/api/admin/users${qs(sp)}`);
  const count = (r: string) => counts.find((c) => c.role === r)?.n ?? 0;

  return (
    <div className="animate-fade-in">
      <PageHeader
        title="Users"
        description="Accounts, roles and access. Every change is recorded in the audit log."
        actions={
          <>
            <Link href="/admin/users/roles" className={buttonClass("secondary", "md")}><KeyRound /> Roles and permissions</Link>
            <a href="/api/export/users" className={buttonClass("secondary", "md")}><Download /> CSV</a>
            <Link href="/admin/users/new" className={buttonClass("primary", "md")}><UserPlus /> New account</Link>
          </>
        }
      />
      <ListProvider>
        <FilterTabs
          name="role"
          className="mb-3"
          options={[
            { value: "", label: "Everyone", count: counts.reduce((s, c) => s + c.n, 0) },
            ...Object.entries(ROLE_LABELS).map(([value, label]) => ({ value, label: `${label}s`, count: count(value) })),
          ]}
        />
        <FilterBar filterKeys={["q", "status"]}>
          <SearchInput placeholder="Name, email or phone" />
          <FilterSelect name="status" label="Status" options={Object.entries(USER_STATUS_LABELS).map(([value, label]) => ({ value, label }))} />
        </FilterBar>
        <PendingRegion className="overflow-hidden rounded-xl border border-border bg-surface">
          {rows.length === 0 ? <EmptyState title="No accounts match" /> : (
            <Table>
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
                    <TD className="whitespace-nowrap">{labelOf(ROLE_LABELS, u.role)}{u.shelter && <span className="block text-xs text-muted-foreground">{u.shelter}</span>}</TD>
                    <TD><UserStatusBadge value={u.status} /></TD>
                    <TD className="whitespace-nowrap text-muted-foreground">{u.last_login_at ? formatRelative(u.last_login_at) : "Never"}</TD>
                    <TD className="whitespace-nowrap text-muted-foreground">{formatDate(u.created_at)}</TD>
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
