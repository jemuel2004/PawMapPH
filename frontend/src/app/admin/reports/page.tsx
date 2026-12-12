import type { Metadata } from "next";
import { PrintButton } from "@/components/shared/print-button";
import { PageHeader } from "@/components/ui/layout-bits";
import { periodRange } from "@pawmap/shared/analytics";
import { getParam, type SearchParams } from "@pawmap/shared/list-params";
import { can, REPORT_PERMISSIONS } from "@pawmap/shared/permissions";
import type { AnalyticsOverview } from "@pawmap/shared/types";
import { api, qs } from "@/services/api-client";
import { requirePermission } from "@/services/auth";
import { getPublicSettings } from "@/services/settings";
import { AnalyticsFilters } from "../analytics/filters";
import { Downloads, type Dataset } from "./downloads";
import { Summary } from "./summary";

export const metadata: Metadata = { title: "Reports and exports" };

/** The printable summary (for people who see analytics) and every download the person's role includes. */
export default async function ReportsPage({ searchParams }: { searchParams: Promise<SearchParams> }) {
  const user = await requirePermission(...REPORT_PERMISSIONS);
  const sp = await searchParams;
  const [overview, datasets, { siteName }] = await Promise.all([
    can(user, "analytics.view") ? api<AnalyticsOverview>(`/api/admin/analytics${qs({ period: getParam(sp, "period"), region: getParam(sp, "region") })}`) : null,
    api<Dataset[]>("/api/export"),
    getPublicSettings(),
  ]);
  const from = overview ? periodRange(overview.period).from?.toISOString().slice(0, 10) : undefined;
  const downloads = datasets.length > 0 && <Downloads datasets={datasets} rescuesFrom={from} exactLocations={user.canViewSensitive} />;

  if (!overview) {
    return (
      <div className="animate-fade-in">
        <PageHeader title="Exports" description="Full tables, for spreadsheets and other programs." />
        <div className="max-w-3xl">{downloads}</div>
      </div>
    );
  }
  return (
    <div className="animate-fade-in">
      <div className="no-print">
        <PageHeader title="Reports and exports" description="A printable summary for the chosen period, and full data downloads." actions={<PrintButton />} />
      </div>
      <AnalyticsFilters regions={overview.regions}>
        <div className={downloads ? "grid items-start gap-6 xl:grid-cols-[1fr_20rem]" : undefined}>
          <Summary overview={overview} siteName={siteName} author={user.fullName} />
          {downloads}
        </div>
      </AnalyticsFilters>
    </div>
  );
}
