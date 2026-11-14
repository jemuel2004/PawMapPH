import * as service from "./analytics.service";
import { query, queryRecord } from "@/utils/handlers";

export const analyticsController = {
  overview: query((req) => service.overview(queryRecord(req))),
};
