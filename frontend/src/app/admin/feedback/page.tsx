import type { Metadata } from "next";
import { MessageSquare } from "lucide-react";
import { FilterBar, FilterSelect, FilterTabs, ListProvider, Pagination, PendingRegion } from "@/components/data/list-controls";
import { FeedbackStatusBadge } from "@/components/shared/status";
import { EmptyState, PageHeader, TextLink } from "@/components/ui/layout-bits";
import { requirePermission } from "@/services/auth";
import { can, type Permission } from "@pawmap/shared/permissions";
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

/** Where the thing a message is about can be opened, and what that takes. */
const TARGET_PAGES: Record<string, { page: string; needs: Permission }> = {
  vet_service: { page: "services", needs: "services.view" },
  shelter: { page: "shelters", needs: "shelters.view" },
  species: { page: "species", needs: "species.view" },
  observation: { page: "records", needs: "records.view" },
};

export default async function AdminFeedback({ searchParams }: { searchParams: Promise<SearchParams> }) {
  const user = await requirePermission("feedback.view");
  const sp = await searchParams;
  const p = readListParams(sp, { sorts: ["created"] as const, defaultSort: "created" });
  const { rows, total, counts } = await api<FeedbackList>(`/api/admin/feedback${qs(sp)}`);
  const status = p.get("status");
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
                const target = f.target_id ? TARGET_PAGES[f.target_type] : undefined;
                return (
                  <li key={f.id} className="grid gap-x-4 gap-y-2.5 rounded-xl border border-border bg-surface p-4 sm:grid-cols-[minmax(0,1fr)_auto]">
                    <div>
                      <p className="font-medium">
                        {labelOf(FEEDBACK_ISSUE_LABELS, f.issue_type)}
                        {f.target_label && <> · <TextLink className="underline" href={target && can(user, target.needs) && `/admin/${target.page}/${f.target_id}`}>{f.target_label}</TextLink></>}
                      </p>
                      <p className="text-xs text-muted-foreground">{f.reference_code} · {labelOf(FEEDBACK_TARGET_LABELS, f.target_type)} · {f.reporter ?? "Deleted account"} · {formatRelative(f.created_at)}</p>
                    </div>
                    {/* Under the message on phones. The other tabs already say the status. */}
                    <div className="flex items-center gap-2 empty:hidden max-sm:order-last">
                      {status === "all" && <FeedbackStatusBadge value={f.status} />}
                      {can(user, "feedback.edit") && <RespondDialog id={f.id} refCode={f.reference_code} status={f.status} response={f.admin_response} />}
                    </div>
                    <div className="space-y-2 text-sm sm:col-span-2">
                      <p>{f.message}</p>
                      {f.suggested_correction && <p className="rounded-md bg-surface-muted px-3 py-2"><span className="font-medium">Suggested: </span>{f.suggested_correction}</p>}
                      {f.photos.length > 0 && (
                        <div className="flex gap-2">
                          {f.photos.map((ph) => (
                            <a key={ph} href={`/api/files/${ph}`} target="_blank" rel="noreferrer">
                              {/* eslint-disable-next-line @next/next/no-img-element */}
                              <img src={`/api/files/${ph}`} alt="Attached photo" className="size-16 rounded-md border border-border object-cover" />
                            </a>
                          ))}
                        </div>
                      )}
                      {f.admin_response && <p className="text-muted-foreground"><span className="font-medium text-foreground">Reply: </span>{f.admin_response}</p>}
                    </div>
                  </li>
                );
              })}
            </ul>
          )}
          <Pagination page={p.page} pageSize={p.size} total={total} framed />
        </PendingRegion>
      </ListProvider>
    </div>
  );
}
