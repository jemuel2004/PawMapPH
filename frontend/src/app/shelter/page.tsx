import type { Metadata } from "next";
import Link from "next/link";
import { ChevronRight, Plus } from "lucide-react";
import { AnimalPhoto } from "@/components/shared/animal-photo";
import { VerificationNotice } from "@/components/shelter/verification-notice";
import { AnimalStatusBadge, ApplicationStatusBadge, ConditionBadge, VerificationBadge } from "@/components/shared/status";
import { buttonClass } from "@/components/ui/button";
import { PageHeader, Panel, ProgressBar, Stat, StatStrip } from "@/components/ui/layout-bits";
import { requireShelterManager } from "@/services/auth";
import { can } from "@pawmap/shared/permissions";
import { INTAKE_TYPE_LABELS, SHELTER_ANIMAL_TYPES } from "@pawmap/shared/constants";
import { formatDate, formatRelative } from "@pawmap/shared/format";
import { cn, labelOf, pluralize } from "@/utils";
import { api } from "@/services/api-client";
import { type ManagedShelter } from "@pawmap/shared/types";

type Dashboard = {
  shelter: ManagedShelter;
  c: { in_care: number; available: number; reserved: number; unlisted: number; new_apps: number; interviews: number; adopted_month: number; adopted_year: number };
  applications: { id: number; reference_code: string; status: string; applicant: string; animal: string; created_at: Date }[];
  intakes: { id: number; name: string; animal_type: string; intake_type: string; intake_date: Date; status: string; photo: string | null }[];
  followupsDue: { id: number; animal: string; adopter_name: string; adopted_on: Date; last_followup: Date | null }[];
  attention: { id: number; name: string; condition: string; status: string }[];
};

export const metadata: Metadata = { title: "Shelter dashboard" };

export default async function ShelterDashboard() {
  const user = await requireShelterManager();
  const seesAnimals = can(user, "shelter_animals.view");
  const seesApplications = can(user, "shelter_applications.view");
  const seesAdoptions = can(user, "shelter_adoptions.view");
  const { shelter, c, applications, intakes, followupsDue, attention } = await api<Dashboard>("/api/shelter/dashboard");
  const total = shelter.capacity_total;
  const used = c.in_care / Math.max(1, total ?? 0);

  return (
    <div className="animate-fade-in">
      <PageHeader
        title={shelter.name}
        description={[shelter.city_name, shelter.province_name].filter(Boolean).join(", ") || undefined}
        meta={<VerificationBadge value={shelter.verification_status} />}
        actions={can(user, "shelter_animals.create") && <Link href="/shelter/animals/new" className={buttonClass("primary", "md")}><Plus /> Record an intake</Link>}
      />
      <VerificationNotice shelter={shelter} />

      <StatStrip className="mb-6">
        <Stat label="Animals in care" value={c.in_care} hint={`${c.available} available · ${c.reserved} reserved`} href={seesAnimals ? "/shelter/animals" : undefined} />
        {seesApplications && <Stat label="Applications to review" value={c.new_apps} hint={c.interviews > 0 && `${pluralize(c.interviews, "interview")} scheduled`} href="/shelter/applications" />}
        {seesAdoptions && <Stat label="Adopted this month" value={c.adopted_month} hint={`${c.adopted_year} this year`} href="/shelter/adoptions" />}
        {seesAnimals && <Stat label="Not yet listed" value={c.unlisted} hint="In care without an adoption listing" href="/shelter/animals?status=in_care" />}
      </StatStrip>

      <div className="grid gap-6 xl:grid-cols-[1.3fr_1fr]">
        <div className="space-y-6">
          {seesApplications && (
            <Panel title="Applications to handle" actions={<Link href="/shelter/applications" className="text-sm text-primary hover:underline">All applications</Link>} bodyClassName="p-0">
              {applications.length === 0 ? <p className="px-5 py-4 text-sm text-muted-foreground">No open applications.</p> : (
                <ul className="divide-y divide-border">
                  {applications.map((a) => (
                    <li key={a.id}>
                      <Link href={`/shelter/applications/${a.id}`} className="flex items-center gap-3 px-5 py-3 hover:bg-surface-muted">
                        <div className="flex min-w-0 flex-1 flex-wrap items-center justify-between gap-x-3 gap-y-1">
                          <div className="min-w-0 flex-1 basis-40">
                            <p className="text-sm"><span className="font-medium">{a.applicant}</span> <span className="text-muted-foreground">wants to adopt</span> <span className="font-medium">{a.animal}</span></p>
                            <p className="text-xs text-subtle-foreground"><span className="font-mono">{a.reference_code}</span> · {formatRelative(a.created_at)}</p>
                          </div>
                          <ApplicationStatusBadge value={a.status} />
                        </div>
                        <ChevronRight className="size-4 shrink-0 text-subtle-foreground" aria-hidden />
                      </Link>
                    </li>
                  ))}
                </ul>
              )}
            </Panel>
          )}
          {seesAnimals && (
            <Panel title="Recent intakes" actions={<Link href="/shelter/animals" className="text-sm text-primary hover:underline">All animals</Link>} bodyClassName="p-0">
              {intakes.length === 0 ? <p className="px-5 py-4 text-sm text-muted-foreground">No animals recorded yet. Start with an intake.</p> : (
                <ul className="divide-y divide-border">
                  {intakes.map((a) => (
                    <li key={a.id}>
                      <Link href={`/shelter/animals/${a.id}`} className="flex items-center gap-3 px-5 py-2.5 hover:bg-surface-muted">
                        <AnimalPhoto photoId={a.photo} type={a.animal_type} alt={a.name} className="size-10 shrink-0 rounded-md" sizes="sm" />
                        <div className="flex min-w-0 flex-1 flex-wrap items-center justify-between gap-x-3 gap-y-1">
                          <div className="min-w-0 flex-1 basis-40">
                            <p className="text-sm font-medium">{a.name}</p>
                            <p className="text-xs text-muted-foreground">{labelOf(SHELTER_ANIMAL_TYPES, a.animal_type)} · {labelOf(INTAKE_TYPE_LABELS, a.intake_type)} · {formatDate(a.intake_date)}</p>
                          </div>
                          <AnimalStatusBadge value={a.status} />
                        </div>
                      </Link>
                    </li>
                  ))}
                </ul>
              )}
            </Panel>
          )}
        </div>
        <div className="space-y-6">
          <Panel title="Capacity" actions={<Link href="/shelter/capacity" className="text-sm text-primary hover:underline">{!can(user, "shelter.edit") ? "Details" : total == null ? "Set it" : "Manage"}</Link>}>
            {total == null ? <p className="text-sm text-muted-foreground">Not set yet, so rescuers can&apos;t see how many animals you can take.</p> : (
              <>
                <p className="mb-2 text-sm"><span className="tabular text-lg font-semibold">{c.in_care}</span> <span className="text-muted-foreground">of {total} spaces used</span></p>
                <ProgressBar value={Math.min(1, used)} tone={used >= 0.95 ? "danger" : used >= 0.8 ? "warning" : "primary"} label={`${c.in_care} of ${total} spaces used`} />
                <p className="mt-2 text-sm text-muted-foreground">
                  {shelter.accepts_intake ? `${Math.max(0, total - c.in_care)} spaces free. Rescuers can bring animals to you.` : "Not accepting new animals. Rescuers are told to choose another shelter."}
                </p>
              </>
            )}
          </Panel>
          {seesAnimals && (
            <Panel title="Needs medical attention" bodyClassName="p-0">
              {attention.length === 0 ? <p className="px-5 py-4 text-sm text-muted-foreground">No animals are critical or under treatment.</p> : (
                <ul className="divide-y divide-border">
                  {attention.map((a) => (
                    <li key={a.id}>
                      <Link href={`/shelter/animals/${a.id}`} className="flex items-center justify-between gap-3 px-5 py-2.5 text-sm hover:bg-surface-muted">
                        <span className="font-medium">{a.name}</span>
                        <ConditionBadge value={a.condition} />
                      </Link>
                    </li>
                  ))}
                </ul>
              )}
            </Panel>
          )}
          {seesAdoptions && (
            <Panel title="Follow-ups due" description="Adoptions from the last six months without a check-in in 45 days." bodyClassName="p-0">
              {followupsDue.length === 0 ? <p className="px-5 py-4 text-sm text-muted-foreground">All recent adoptions have been checked on.</p> : (
                <ul className="divide-y divide-border">
                  {followupsDue.map((f) => (
                    <li key={f.id}>
                      <Link href={`/shelter/adoptions/${f.id}`} className={cn("flex items-center justify-between gap-3 px-5 py-2.5 text-sm hover:bg-surface-muted")}>
                        <span><span className="font-medium">{f.animal}</span> <span className="text-muted-foreground">with {f.adopter_name}</span></span>
                        <span className="shrink-0 text-xs text-subtle-foreground">{f.last_followup ? `Last ${formatRelative(f.last_followup)}` : `Adopted ${formatRelative(f.adopted_on)}`}</span>
                      </Link>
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
