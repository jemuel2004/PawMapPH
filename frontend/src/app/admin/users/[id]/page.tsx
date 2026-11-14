import type { Metadata } from "next";
import Link from "next/link";
import { notFound } from "next/navigation";
import { UserStatusBadge } from "@/components/shared/status";
import { Avatar, DescriptionList, PageHeader, Panel } from "@/components/ui/layout-bits";
import { requireRole } from "@/services/auth";
import { ROLE_LABELS, type Role, type UserStatus } from "@pawmap/shared/constants";
import { formatDate, formatDateTime, formatRelative } from "@pawmap/shared/format";
import { DetailsForm, PasswordReset, RoleControl, SensitiveToggle, StatusControl } from "./controls";
import { api } from "@/services/api-client";

type AdminUser = {
  u: { id: string; full_name: string; email: string; phone: string | null; role: Role; status: UserStatus; shelter_id: string | null; shelter_name: string | null; can_view_sensitive: boolean; must_change_password: boolean; created_at: Date; last_login_at: Date | null; avatar_url: string | null };
  shelters: { id: string; name: string }[];
  counts: { reports: number; cases: number; resolved: number; applications: number; posts: number; feedback: number };
  activity: { id: number; summary: string; created_at: Date; ip: string | null }[];
  sessions: { n: number }[];
};

export const metadata: Metadata = { title: "Account" };

export default async function AdminUserPage({ params }: { params: Promise<{ id: string }> }) {
  const admin = await requireRole("admin");
  const { id } = await params;
  if (!/^[0-9a-f-]{36}$/i.test(id)) notFound();
  const { u, shelters, counts, activity, sessions } = await api<AdminUser>(`/api/admin/users/${id}`);
  const isSelf = admin.id === u.id;

  return (
    <div className="animate-fade-in">
      <PageHeader
        breadcrumbs={[{ label: "Users", href: "/admin/users" }, { label: u.full_name }]}
        title={<span className="flex items-center gap-3"><Avatar name={u.full_name} src={u.avatar_url} size="lg" />{u.full_name}</span>}
        meta={<><span className="text-sm text-muted-foreground">{ROLE_LABELS[u.role]}{u.shelter_name ? ` · ${u.shelter_name}` : ""}</span><UserStatusBadge value={u.status} /></>}
      />
      <div className="grid gap-6 xl:grid-cols-[1.4fr_1fr]">
        <div className="space-y-6">
          <Panel title="Account details"><DetailsForm id={u.id} fullName={u.full_name} email={u.email} phone={u.phone} /></Panel>
          <Panel title="Recent activity" actions={<Link href={`/admin/audit?actor=${u.id}`} className="text-sm text-primary hover:underline">Full log</Link>} bodyClassName="p-0">
            {activity.length === 0 ? <p className="px-5 py-4 text-sm text-muted-foreground">No recorded activity yet.</p> : (
              <ul className="divide-y divide-border">
                {activity.map((a) => (
                  <li key={a.id} className="flex justify-between gap-3 px-5 py-2.5 text-sm">
                    <span>{a.summary}</span>
                    <span className="shrink-0 text-xs text-subtle-foreground" title={a.ip ?? undefined}>{formatRelative(a.created_at)}</span>
                  </li>
                ))}
              </ul>
            )}
          </Panel>
        </div>
        <div className="space-y-6">
          <Panel title="Role"><RoleControl id={u.id} role={u.role} shelterId={u.shelter_id} shelters={shelters} isSelf={isSelf} /></Panel>
          <Panel title="Access"><SensitiveToggle id={u.id} allowed={u.can_view_sensitive} isAdmin={u.role === "admin"} /></Panel>
          <Panel title="Sign-in and status">
            <DescriptionList columns={2} className="mb-4" items={[
              { label: "Joined", value: formatDate(u.created_at) },
              { label: "Last sign-in", value: u.last_login_at ? formatDateTime(u.last_login_at) : "Never" },
              { label: "Active sessions", value: sessions[0].n },
              { label: "Password", value: u.must_change_password ? "Temporary, must change" : "Set by the user" },
            ]} />
            <div className="space-y-3 border-t border-border pt-4">
              <PasswordReset id={u.id} name={u.full_name} />
              <StatusControl id={u.id} name={u.full_name} status={u.status} isSelf={isSelf} />
            </div>
          </Panel>
          <Panel title="Contributions">
            <DescriptionList columns={2} items={[
              { label: "Rescue reports", value: counts.reports },
              ...(u.role === "rescuer" ? [{ label: "Cases handled", value: `${counts.cases} (${counts.resolved} resolved)` }] : []),
              { label: "Lost and found posts", value: counts.posts },
              { label: "Adoption applications", value: counts.applications },
              { label: "Corrections sent", value: counts.feedback },
            ]} />
          </Panel>
        </div>
      </div>
    </div>
  );
}
