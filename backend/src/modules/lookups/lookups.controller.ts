import { can } from "@pawmap/shared/permissions";
import { getCurrentUser } from "@/lib/auth";
import { query } from "@/utils/handlers";
import * as service from "./lookups.service";

export const lookupsController = {
  /** GET /lookups/categories[?all=1] — `all` is honoured for people who edit records or species. */
  categories: query(async (req) => {
    const all = req.query.all === "1" && can(await getCurrentUser(), "records.view", "species.view");
    return service.categories(all);
  }),
  shelters: query(() => service.shelterOptions()),
};
