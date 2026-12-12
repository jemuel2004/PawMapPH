import type { Metadata } from "next";
import Link from "next/link";
import { Plus, Search } from "lucide-react";
import { AnimalPhoto } from "@/components/shared/animal-photo";
import { LostFoundStatusBadge } from "@/components/shared/status";
import { Badge } from "@/components/ui/badge";
import { buttonClass } from "@/components/ui/button";
import { EmptyState } from "@/components/ui/layout-bits";
import { requireUser } from "@/services/auth";
import { can } from "@pawmap/shared/permissions";
import { LF_KIND_LABELS, PET_TYPES } from "@pawmap/shared/constants";
import { formatDate } from "@pawmap/shared/format";
import { labelOf } from "@/utils";
import { api } from "@/services/api-client";

type MyPosts = {
  rows: { id: number; reference_code: string; kind: string; pet_name: string | null; animal_type: string; color: string; status: string; event_date: string; responses: number; photo: string | null }[];
};

export const metadata: Metadata = { title: "My lost and found posts" };

export default async function MyLostFoundPage() {
  const user = await requireUser();
  const { rows } = await api<MyPosts>("/api/account/lost-found");
  return (
    <div>
      {can(user, "posts.create") && (
        <div className="mb-4 flex justify-end">
          <Link href="/lost-found/new" className={buttonClass("primary", "sm")}><Plus /> Post a pet</Link>
        </div>
      )}
      {rows.length === 0 ? (
        <div className="rounded-xl border border-border bg-surface">
          <EmptyState icon={<Search />} title="No posts yet" description="Post a missing or found pet to see possible matches from nearby reports." />
        </div>
      ) : (
        <ul className="space-y-2">
          {rows.map((r) => (
            <li key={r.id}>
              <Link href={`/lost-found/${r.id}`} className="flex items-center gap-4 rounded-xl border border-border bg-surface p-3 hover:border-border-strong">
                <AnimalPhoto photoId={r.photo} type={r.animal_type} alt="" sizes="sm" className="size-16 shrink-0 rounded-md" />
                <div className="min-w-0 flex-1">
                  <div className="flex flex-wrap items-center gap-2">
                    <p className="font-medium">{r.pet_name ?? labelOf(PET_TYPES, r.animal_type)}</p>
                    <Badge tone={r.kind === "lost" ? "serious" : "info"}>{labelOf(LF_KIND_LABELS, r.kind)}</Badge>
                    <LostFoundStatusBadge value={r.status} />
                  </div>
                  <p className="mt-0.5 text-sm text-muted-foreground">{r.color} · {formatDate(r.event_date)} · {r.reference_code}</p>
                </div>
                <span className="hidden shrink-0 text-sm text-muted-foreground sm:block">{r.responses} {r.responses === 1 ? "response" : "responses"}</span>
              </Link>
            </li>
          ))}
        </ul>
      )}
    </div>
  );
}
