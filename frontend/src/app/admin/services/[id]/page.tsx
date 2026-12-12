import type { Metadata } from "next";
import Link from "next/link";
import { notFound } from "next/navigation";
import { saveService } from "@/actions/directory";
import { ServiceForm, type ServiceFormValues } from "@/components/forms/listing-forms";
import { ServiceDetails } from "@/components/shared/listing-details";
import { FeedbackStatusBadge, VerificationBadge } from "@/components/shared/status";
import { buttonClass } from "@/components/ui/button";
import { DescriptionList, PageHeader, Panel } from "@/components/ui/layout-bits";
import { requirePermission } from "@/services/auth";
import { can } from "@pawmap/shared/permissions";
import { FEEDBACK_ISSUE_LABELS } from "@pawmap/shared/constants";
import { formatDate, formatDateTime } from "@pawmap/shared/format";
import { labelOf } from "@/utils";
import { ServiceVerify } from "./verify";
import { api } from "@/services/api-client";

type AdminService = {
  v: ServiceFormValues & { id: number; slug: string; name: string; verification_status: string; verification_note: string | null; verified_at: Date | null; created_at: Date; source_name: string | null; source_url: string | null; source_record_id: string | null; last_confirmed_at: Date | null };
  feedback: { id: number; reference_code: string; issue_type: string; message: string; status: string; created_at: Date }[];
};

export const metadata: Metadata = { title: "Veterinary service" };

export default async function AdminServicePage({ params }: { params: Promise<{ id: string }> }) {
  const user = await requirePermission("services.view");
  const { id } = await params;
  if (!/^\d+$/.test(id)) notFound();
  const { v, feedback } = await api<AdminService>(`/api/admin/services/${id}`);

  return (
    <div className="animate-fade-in">
      <PageHeader
        breadcrumbs={[{ label: "Veterinary services", href: "/admin/services" }, { label: v.name }]}
        title={v.name}
        meta={<VerificationBadge value={v.verification_status} />}
        actions={
          <>
            <Link href={`/services/vets/${v.slug}`} className={buttonClass("ghost", "sm")}>Public page</Link>
            {can(user, "services.approve") && <ServiceVerify id={v.id} status={v.verification_status} />}
          </>
        }
      />
      <div className="grid gap-6 xl:grid-cols-[1.6fr_1fr]">
        <Panel className="self-start">{can(user, "services.edit") ? <ServiceForm values={v} action={saveService} /> : <ServiceDetails v={v} />}</Panel>
        <div className="space-y-6">
          <Panel title="Provenance">
            <DescriptionList columns={1} items={[
              { label: "Source", value: v.source_url ? <a className="text-primary hover:underline" href={v.source_url} target="_blank" rel="noreferrer">{v.source_name}</a> : v.source_name ?? "Added on PawMap" },
              { label: "Source ID", value: v.source_record_id },
              { label: "Added", value: formatDate(v.created_at) },
              { label: "Verified", value: v.verified_at ? formatDateTime(v.verified_at) : "Not yet" },
              { label: "Last confirmed", value: v.last_confirmed_at ? formatDate(v.last_confirmed_at) : "Never" },
              { label: "Verification note", value: v.verification_note },
            ]} />
          </Panel>
          {can(user, "feedback.view") && (
            <Panel title="Reported problems" bodyClassName="p-0">
              {feedback.length === 0 ? <p className="px-5 py-4 text-sm text-muted-foreground">No one has reported a problem with this listing.</p> : (
                <ul className="divide-y divide-border">
                  {feedback.map((f) => (
                    <li key={f.id} className="px-5 py-3 text-sm">
                      <div className="flex items-center justify-between gap-2">
                        <span className="font-medium">{labelOf(FEEDBACK_ISSUE_LABELS, f.issue_type)}</span>
                        <FeedbackStatusBadge value={f.status} />
                      </div>
                      <p className="mt-1 text-muted-foreground">{f.message}</p>
                      <Link href="/admin/feedback?status=all" className="mt-1 inline-block text-xs text-primary hover:underline">{f.reference_code}</Link>
                    </li>
                  ))}
                </ul>
              )}
            </Panel>
          )}
        </div>
      </div>
    </div>
  );
}
