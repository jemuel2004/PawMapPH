import type { Metadata } from "next";
import Link from "next/link";
import { Flag } from "lucide-react";
import { FeedbackStatusBadge } from "@/components/shared/status";
import { buttonClass } from "@/components/ui/button";
import { EmptyState } from "@/components/ui/layout-bits";
import { requireUser } from "@/services/auth";
import { can } from "@pawmap/shared/permissions";
import { FEEDBACK_ISSUE_LABELS, FEEDBACK_TARGET_LABELS } from "@pawmap/shared/constants";
import { formatDate, formatRelative } from "@pawmap/shared/format";
import { labelOf } from "@/utils";
import { api } from "@/services/api-client";

type MyFeedback = {
  rows: { id: number; reference_code: string; target_type: string; target_label: string | null; issue_type: string; message: string; status: string; admin_response: string | null; created_at: Date; handled_at: Date | null }[];
};

export const metadata: Metadata = { title: "My corrections" };

export default async function MyFeedback() {
  const user = await requireUser();
  const { rows } = await api<MyFeedback>("/api/account/feedback");
  return (
    <div>
      {can(user, "corrections.create") && (
        <div className="mb-4 flex justify-end">
          <Link href="/feedback" className={buttonClass("secondary", "sm")}><Flag /> Report a correction</Link>
        </div>
      )}
      {rows.length === 0 ? (
        <div className="rounded-xl border border-border bg-surface">
          <EmptyState icon={<Flag />} title="No reports yet" description="Use “Suggest a correction” on any animal, clinic or shelter page to tell us what's wrong." />
        </div>
      ) : (
        <ul className="space-y-3">
          {rows.map((f) => (
            <li key={f.id} className="rounded-xl border border-border bg-surface p-4">
              <div className="flex flex-wrap items-start justify-between gap-2">
                <div>
                  <p className="font-medium">{labelOf(FEEDBACK_ISSUE_LABELS, f.issue_type)}: {f.target_label ?? labelOf(FEEDBACK_TARGET_LABELS, f.target_type)}</p>
                  <p className="text-xs text-muted-foreground">{f.reference_code} · sent {formatDate(f.created_at)}</p>
                </div>
                <FeedbackStatusBadge value={f.status} />
              </div>
              <p className="mt-2 text-sm text-muted-foreground">{f.message}</p>
              {f.admin_response && (
                <div className="mt-3 rounded-md bg-surface-muted px-3 py-2 text-sm">
                  <p className="text-xs font-medium text-muted-foreground">PawMap PH team · {f.handled_at ? formatRelative(f.handled_at) : ""}</p>
                  <p className="mt-0.5">{f.admin_response}</p>
                </div>
              )}
            </li>
          ))}
        </ul>
      )}
    </div>
  );
}
