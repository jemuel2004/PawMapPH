import type { AnalyticsOverview } from "@pawmap/shared/types";
import { communityAnalytics, observationAnalytics, readPeriod, rescueAnalytics } from "@/lib/analytics";
import { listRegions } from "@/lib/geo";
import { getParam } from "@pawmap/shared/list-params";

/** Data for /admin/analytics. */
export async function overview(sp: Record<string, string | undefined>): Promise<AnalyticsOverview> {
  const period = readPeriod(getParam(sp, "period"));
  const regions = await listRegions();
  const regionParam = getParam(sp, "region");
  const region = regions.find((r) => r.code === regionParam) ?? null;
  const filters = { period, region: region?.code ?? null };

  const [rescue, obs, community] = await Promise.all([rescueAnalytics(filters), observationAnalytics(filters), communityAnalytics(filters)]);
  return { period, regions, region, rescue, obs, community };
}
