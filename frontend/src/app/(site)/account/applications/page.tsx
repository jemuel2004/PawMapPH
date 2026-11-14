import type { Metadata } from "next";
import Link from "next/link";
import { Heart } from "lucide-react";
import { AnimalPhoto } from "@/components/shared/animal-photo";
import { ApplicationStatusBadge } from "@/components/shared/status";
import { buttonClass } from "@/components/ui/button";
import { EmptyState } from "@/components/ui/layout-bits";
import { requireUser } from "@/services/auth";
import { formatDate, formatRelative } from "@pawmap/shared/format";
import { WithdrawButton } from "./withdraw";
import { api } from "@/services/api-client";

type MyApplications = {
  rows: { id: number; reference_code: string; status: string; status_note: string | null; created_at: Date; updated_at: Date; listing_id: number; animal_name: string; animal_type: string; shelter_name: string; photo: string | null }[];
};

export const metadata: Metadata = { title: "My adoption applications" };

export default async function MyApplications() {
  await requireUser();
  const { rows } = await api<MyApplications>("/api/account/applications");

  if (rows.length === 0) {
    return (
      <div className="rounded-xl border border-border bg-surface">
        <EmptyState icon={<Heart />} title="No applications yet" description="When you apply to adopt, you can follow each application here." action={<Link href="/adopt" className={buttonClass("primary", "sm")}>Browse animals</Link>} />
      </div>
    );
  }
  return (
    <ul className="space-y-3">
      {rows.map((a) => (
        <li key={a.id} className="flex flex-col gap-3 rounded-xl border border-border bg-surface p-4 sm:flex-row sm:items-center">
          <Link href={`/adopt/${a.listing_id}`} className="flex min-w-0 flex-1 items-center gap-4">
            <AnimalPhoto photoId={a.photo} type={a.animal_type} alt="" sizes="sm" className="size-16 shrink-0 rounded-md" />
            <div className="min-w-0">
              <div className="flex flex-wrap items-center gap-2">
                <p className="font-medium">{a.animal_name}</p>
                <ApplicationStatusBadge value={a.status} />
              </div>
              <p className="mt-0.5 text-sm text-muted-foreground">{a.shelter_name} · {a.reference_code} · applied {formatDate(a.created_at)}</p>
              {a.status_note && <p className="mt-1 text-sm">{a.status_note}</p>}
              <p className="mt-1 text-xs text-subtle-foreground">Updated {formatRelative(a.updated_at)}</p>
            </div>
          </Link>
          {["submitted", "under_review", "interview", "approved"].includes(a.status) && <WithdrawButton id={a.id} name={a.animal_name} />}
        </li>
      ))}
    </ul>
  );
}
