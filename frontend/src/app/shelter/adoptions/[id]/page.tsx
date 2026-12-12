import type { Metadata } from "next";
import { notFound } from "next/navigation";
import { Phone } from "lucide-react";
import { AnimalPhoto } from "@/components/shared/animal-photo";
import { AnimalStatusBadge } from "@/components/shared/status";
import { Badge } from "@/components/ui/badge";
import { DescriptionList, PageHeader, Panel, TextLink } from "@/components/ui/layout-bits";
import { requireShelterManager } from "@/services/auth";
import { can } from "@pawmap/shared/permissions";
import { FOLLOWUP_METHOD_LABELS, SHELTER_ANIMAL_TYPES, WELLBEING_LABELS } from "@pawmap/shared/constants";
import { formatDate, formatPeso } from "@pawmap/shared/format";
import { labelOf, pluralize, telHref } from "@/utils";
import { FollowupForm } from "./followup-form";
import { api } from "@/services/api-client";

type AdoptionPage = {
  d: { id: number; adopter_name: string; adopter_phone: string | null; adopter_email: string | null; adopted_on: Date; fee_paid: string | null; notes: string | null; application_id: number | null; reference_code: string | null; recorded_by: string | null; animal_id: number; animal: string; animal_type: string; animal_status: string; photo: string | null; days_home: number };
  followups: { id: number; followup_date: Date; method: string; wellbeing: string; notes: string | null; recorded_by: string | null }[];
};

export const metadata: Metadata = { title: "Adoption" };

const WELLBEING_TONE = { thriving: "success", adjusting: "info", concerns: "warning", returned: "danger" } as const;

export default async function AdoptionPage({ params }: { params: Promise<{ id: string }> }) {
  const user = await requireShelterManager("shelter_adoptions.view");
  const { id } = await params;
  if (!/^\d+$/.test(id)) notFound();
  const { d, followups } = await api<AdoptionPage>(`/api/shelter/adoptions/${id}`);
  const returned = followups.some((f) => f.wellbeing === "returned");

  return (
    <div className="animate-fade-in">
      <PageHeader
        breadcrumbs={[{ label: "Adoption history", href: "/shelter/adoptions" }, { label: d.animal }]}
        title={<span className="flex items-center gap-3"><AnimalPhoto photoId={d.photo} type={d.animal_type} alt={d.animal} className="size-12 rounded-lg" sizes="sm" />{d.animal} with {d.adopter_name}</span>}
        meta={<AnimalStatusBadge value={d.animal_status} />}
      />
      <div className="grid gap-6 xl:grid-cols-[1.4fr_1fr]">
        <div className="space-y-6">
          {!returned && can(user, "shelter_adoptions.create") && (
            <Panel title="Record a follow-up" description="Check in at about two weeks, three months and six months after adoption.">
              <FollowupForm adoptionId={d.id} animal={d.animal} />
            </Panel>
          )}
          <Panel title="Follow-ups" bodyClassName="p-0">
            {followups.length === 0 ? <p className="px-5 py-4 text-sm text-muted-foreground">No follow-ups yet.</p> : (
              <ol className="divide-y divide-border">
                {followups.map((f) => (
                  <li key={f.id} className="px-5 py-3">
                    <div className="flex flex-wrap items-center gap-2">
                      <Badge tone={WELLBEING_TONE[f.wellbeing as keyof typeof WELLBEING_TONE] ?? "neutral"}>{labelOf(WELLBEING_LABELS, f.wellbeing)}</Badge>
                      <span className="text-sm text-muted-foreground">{labelOf(FOLLOWUP_METHOD_LABELS, f.method)} · {formatDate(f.followup_date)}</span>
                    </div>
                    {f.notes && <p className="mt-1.5 whitespace-pre-line text-sm">{f.notes}</p>}
                    {f.recorded_by && <p className="mt-1 text-xs text-subtle-foreground">Recorded by {f.recorded_by}</p>}
                  </li>
                ))}
              </ol>
            )}
          </Panel>
        </div>
        <div className="space-y-6">
          <Panel title="Adoption">
            <DescriptionList
              columns={2}
              items={[
                { label: "Animal", value: <><TextLink href={can(user, "shelter_animals.view") && `/shelter/animals/${d.animal_id}`}>{d.animal}</TextLink>, {labelOf(SHELTER_ANIMAL_TYPES, d.animal_type).toLowerCase()}</> },
                { label: "Adopted", value: formatDate(d.adopted_on) },
                { label: "Home for", value: returned ? "Returned" : pluralize(d.days_home, "day") },
                { label: "Fee paid", value: d.fee_paid ? formatPeso(Number(d.fee_paid)) : "None" },
                { label: "Through", value: d.application_id ? <TextLink href={can(user, "shelter_applications.view") && `/shelter/applications/${d.application_id}`}>Application {d.reference_code}</TextLink> : "In-person adoption" },
                { label: "Recorded by", value: d.recorded_by },
              ]}
            />
            {d.notes && <p className="mt-3 whitespace-pre-line border-t border-border pt-3 text-sm text-muted-foreground">{d.notes}</p>}
          </Panel>
          <Panel title="Adopter">
            <p className="font-medium">{d.adopter_name}</p>
            {d.adopter_phone && <a href={telHref(d.adopter_phone)} className="mt-1 flex items-center gap-2 text-sm text-primary hover:underline"><Phone className="size-4" aria-hidden /> {d.adopter_phone}</a>}
            {d.adopter_email && <a href={`mailto:${d.adopter_email}`} className="mt-1 block text-sm text-primary hover:underline">{d.adopter_email}</a>}
          </Panel>
        </div>
      </div>
    </div>
  );
}
