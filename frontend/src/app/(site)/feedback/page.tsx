import type { Metadata } from "next";
import { FormCard, PageIntro } from "@/components/shared/page-intro";
import { requirePermission } from "@/services/auth";
import { FEEDBACK_TARGET_LABELS } from "@pawmap/shared/constants";
import { getParam, type SearchParams } from "@pawmap/shared/list-params";
import { FeedbackForm } from "./form";

export const metadata: Metadata = { title: "Report a correction" };

export default async function FeedbackPage({ searchParams }: { searchParams: Promise<SearchParams> }) {
  await requirePermission("corrections.create");
  const sp = await searchParams;
  const target = getParam(sp, "target");
  const targetType = target && target in FEEDBACK_TARGET_LABELS ? target : "general";
  return (
    <div className="mx-auto max-w-2xl px-4 py-8 sm:px-6 sm:py-10">
      <PageIntro className="mb-6" title="Report a correction" description="Wrong information, a closed clinic or a misplaced pin? Tell us and we'll fix it." />
      <FormCard>
        <FeedbackForm
          targetType={targetType}
          targetId={getParam(sp, "id") ?? ""}
          targetLabel={getParam(sp, "label") ?? ""}
        />
      </FormCard>
    </div>
  );
}
