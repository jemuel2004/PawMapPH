import type { Metadata } from "next";
import Link from "next/link";
import { MessageSquare } from "lucide-react";
import { FilterBar, FilterSelect, FilterTabs, ListProvider, Pagination, PendingRegion } from "@/components/data/list-controls";
import { FeedbackStatusBadge } from "@/components/shared/status";
import { EmptyState, PageHeader } from "@/components/ui/layout-bits";
import { requireRole } from "@/services/auth";
import { FEEDBACK_ISSUE_LABELS, FEEDBACK_TARGET_LABELS } from "@pawmap/shared/constants";
import { formatRelative } from "@pawmap/shared/format";
import { readListParams, type SearchParams } from "@pawmap/shared/list-params";
import { labelOf } from "@/utils";
import { RespondDialog } from "./respond";
import { api, qs } from "@/services/api-client";

type FeedbackList = {
  rows: { id: number; reference_code: string; target_type: string; target_id: string | null; target_label: string | null; issue_type: string; message: string; suggested_correction: string | null; status: string; admin_response: string | null; created_at: Date; reporter: string | null; photos: string[] }[];
  total: number;
  counts: { status: string; n: number }[];
};

export const metadata: Metadata = { title: "Feedback" };

function targetHref(type: string, id: string | null) {
  if (!id) return null;
  if (type === "vet_service") return `/admin/services/${id}`;
  if (type === "shelter") return `/admin/shelters/${id}`;
  if (type === "species") return `/admin/species/${id}`;
  if (type === "observation") return `/admin/records/${id}`;
  return null;
}

export default async function AdminFeedback({ searchParams }: { searchParams: Promise<SearchParams> }) {
  await requireRole("admin");
  const sp = await searchParams;
  const p = readListParams(sp, { sorts: ["created"] as const, defaultSort: "created" });
  const { rows, total, counts } = await api<FeedbackList>(`/api/admin/feedback${qs(sp)}`);
  const count = (s: string) => counts.find((c) => c.status === s)?.n ?? 0;

  return (
    <div className="animate-fade-in">
      <PageHeader title="Feedback and corrections" description="Reports of inaccurate animal information and outdated listings. Fix the record, then reply so the person knows." />
      <ListProvider>
        <FilterTabs
          name="status"
          className="mb-3"
          options={[
            { value: "", label: "Open", count: count("open") },
            { value: "in_review", label: "In review", count: count("in_review") },
            { value: "resolved", label: "Resolved", count: count("resolved") },
            { value: "dismissed", label: "Dismissed", count: count("dismissed") },
            { value: "all", label: "All" },
          ]}
        />
        <FilterBar filterKeys={["target"]}>
          <FilterSelect name="target" label="About" options={Object.entries(FEEDBACK_TARGET_LABELS).map(([value, label]) => ({ value, label }))} />
        </FilterBar>
        <PendingRegion>
          {rows.length === 0 ? (
            <div className="rounded-xl border border-border bg-surface"><EmptyState icon={<MessageSquare />} title="Nothing here" description="New corrections from users will show up here." /></div>
          ) : (
            <ul className="space-y-3">
              {rows.map((f) => {
                const href = targetHref(f.target_type, f.target_id);
                return (
                  <li key={f.id} className="rounded-xl border border-border bg-surface p-4">
                    <div className="flex flex-wrap items-start justify-between gap-3">
                      <div className="min-w-0">
                        <p className="font-medium">
                          {labelOf(FEEDBACK_ISSUE_LABELS, f.issue_type)}
                          {f.target_label && <> · {href ? <Link href={href} className="text-primary hover:underline">{f.target_label}</Link> : f.target_label}</>}
                        </p>
                        <p className="text-xs text-muted-foreground">{f.reference_code} · {labelOf(FEEDBACK_TARGET_LABELS, f.target_type)} · {f.reporter ?? "Deleted account"} · {formatRelative(f.created_at)}</p>
                      </div>
                      <div className="flex items-center gap-2">
                        <FeedbackStatusBadge value={f.status} />
                        <RespondDialog id={f.id} refCode={f.reference_code} status={f.status} response={f.admin_response} />
                      </div>
                    </div>
                    <p className="mt-2 text-sm">{f.message}</p>
                    {f.suggested_correction && <p className="mt-2 rounded-md bg-surface-muted px-3 py-2 text-sm"><span className="font-medium">Suggested: </span>{f.suggested_correction}</p>}
                    {f.photos.length > 0 && (
                      <div className="mt-2 flex gap-2">
                        {f.photos.map((ph) => (
                          <a key={ph} href={`/api/files/${ph}`} target="_blank" rel="noreferrer">
                            {/* eslint-disable-next-line @next/next/no-img-element */}
                            <img src={`/api/files/${ph}`} alt="Attached photo" className="size-16 rounded-md border border-border object-cover" />
                          </a>
                        ))}
                      </div>
                    )}
                    {f.admin_response && <p className="mt-2 text-sm text-muted-foreground"><span className="font-medium text-foreground">Reply: </span>{f.admin_response}</p>}
                  </li>
                );
              })}
            </ul>
          )}
          {total > p.size && <div className="mt-4 rounded-xl border border-border bg-surface"><Pagination page={p.page} pageSize={p.size} total={total} /></div>}
        </PendingRegion>
      </ListProvider>
    </div>
  );
}
