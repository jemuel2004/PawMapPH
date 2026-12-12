import type { Metadata } from "next";
import Link from "next/link";
import { notFound } from "next/navigation";
import { saveShelter } from "@/actions/directory";
import { ShelterForm, type ShelterFormValues } from "@/components/forms/listing-forms";
import { ShelterDetails } from "@/components/shared/listing-details";
import { VerificationBadge } from "@/components/shared/status";
import { buttonClass } from "@/components/ui/button";
import { DescriptionList, PageHeader, Panel } from "@/components/ui/layout-bits";
import { requirePermission } from "@/services/auth";
import { can } from "@pawmap/shared/permissions";
import type { VerificationStatus } from "@pawmap/shared/constants";
import { formatDate, formatDateTime } from "@pawmap/shared/format";
import { LinkManager, UnlinkManager, VerificationControls } from "./controls";
import { api } from "@/services/api-client";

type AdminShelter = {
  s: ShelterFormValues & { id: string; slug: string; name: string; verification_status: VerificationStatus; verification_note: string | null; verified_at: Date | null; created_at: Date; source_name: string | null; source_url: string | null };
  /** Email addresses are only there for people who may change managers or see accounts. */
  managers: { id: string; full_name: string; email: string | null; last_login_at: Date | null }[];
  stats: { in_care: number; listed: number; adoptions: number; apps_open: number; rescued_in: number };
};

export const metadata: Metadata = { title: "Shelter" };

export default async function AdminShelterPage({ params }: { params: Promise<{ id: string }> }) {
  const user = await requirePermission("shelters.view");
  const canManage = can(user, "shelters.manage");
  const { id } = await params;
  if (!/^[0-9a-f-]{36}$/i.test(id)) notFound();
  const { s, managers, stats } = await api<AdminShelter>(`/api/admin/shelters/${id}`);

  return (
    <div className="animate-fade-in">
      <PageHeader
        breadcrumbs={[{ label: "Shelters", href: "/admin/shelters" }, { label: s.name }]}
        title={s.name}
        meta={<VerificationBadge value={s.verification_status} />}
        actions={
          <>
            {["verified", "pending"].includes(s.verification_status) && <Link href={`/services/shelters/${s.slug}`} className={buttonClass("ghost", "sm")}>Public page</Link>}
            {can(user, "shelters.approve") && <VerificationControls id={s.id} name={s.name} status={s.verification_status} />}
          </>
        }
      />
      {s.verification_note && <p className="mb-6 rounded-md bg-surface-muted px-4 py-3 text-sm"><span className="font-medium">Verification note: </span>{s.verification_note}</p>}
      <div className="grid gap-6 xl:grid-cols-[1.6fr_1fr]">
        <Panel className="self-start">{can(user, "shelters.edit") ? <ShelterForm values={s} action={saveShelter} /> : <ShelterDetails v={s} />}</Panel>
        <div className="space-y-6">
          <Panel title="Managers" description="Accounts that can update this shelter, its animals and adoptions.">
            {managers.length === 0 ? (
              <p className="text-sm text-muted-foreground">No manager yet.</p>
            ) : (
              <ul className="-my-2 divide-y divide-border">
                {managers.map((m) => (
                  <li key={m.id} className="flex items-center justify-between gap-2 py-2 text-sm">
                    <span className="min-w-0">
                      {can(user, "users.view")
                        ? <Link href={`/admin/users/${m.id}`} className="block truncate font-medium hover:underline">{m.full_name}</Link>
                        : <span className="block truncate font-medium">{m.full_name}</span>}
                      <span className="block truncate text-xs text-muted-foreground">{m.email && `${m.email} · `}{m.last_login_at ? `last seen ${formatDate(m.last_login_at)}` : "never signed in"}</span>
                    </span>
                    {canManage && <UnlinkManager userId={m.id} name={m.full_name} />}
                  </li>
                ))}
              </ul>
            )}
            {canManage && <div className="mt-4"><LinkManager shelterId={s.id} /></div>}
          </Panel>
          <Panel title="Activity">
            <DescriptionList columns={2} items={[
              { label: "Animals in care", value: stats.in_care },
              { label: "Published listings", value: stats.listed },
              { label: "Open applications", value: stats.apps_open },
              { label: "Completed adoptions", value: stats.adoptions },
              { label: "Received from rescues", value: stats.rescued_in },
              { label: "Registered", value: formatDate(s.created_at) },
              { label: "Verified", value: s.verified_at ? formatDateTime(s.verified_at) : "Not yet" },
              { label: "Source", value: s.source_url ? <a className="text-primary hover:underline" href={s.source_url} target="_blank" rel="noreferrer">{s.source_name}</a> : s.source_name ?? "Registered on PawMap" },
            ]} />
          </Panel>
        </div>
      </div>
    </div>
  );
}
