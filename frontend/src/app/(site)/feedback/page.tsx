import type { Metadata } from "next";
import { requireUser } from "@/services/auth";
import { FEEDBACK_TARGET_LABELS } from "@pawmap/shared/constants";
import { getParam, type SearchParams } from "@pawmap/shared/list-params";
import { FeedbackForm } from "./form";

export const metadata: Metadata = { title: "Report a correction" };

export default async function FeedbackPage({ searchParams }: { searchParams: Promise<SearchParams> }) {
  await requireUser();
  const sp = await searchParams;
  const target = getParam(sp, "target");
  const targetType = target && target in FEEDBACK_TARGET_LABELS ? target : "general";
  return (
    <div className="rise mx-auto max-w-2xl px-4 py-8 sm:px-6 sm:py-10">
      <h1 className="text-3xl font-bold sm:text-4xl">Report a correction</h1>
      <p className="mt-2 text-base text-muted-foreground sm:text-lg">
        Wrong information, a closed clinic or a misplaced pin? Tell us and we&apos;ll fix it.
      </p>
      <div className="mt-6 rounded-2xl border border-border bg-surface p-5 shadow-xs sm:p-8 [&>form]:mt-0">
        <FeedbackForm
          targetType={targetType}
          targetId={getParam(sp, "id") ?? ""}
          targetLabel={getParam(sp, "label") ?? ""}
        />
      </div>
    </div>
  );
}
