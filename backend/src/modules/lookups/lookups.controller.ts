import { getCurrentUser } from "@/lib/auth";
import { query } from "@/utils/handlers";
import * as service from "./lookups.service";

export const lookupsController = {
  /** GET /lookups/categories[?all=1] — `all` is honoured for admins only. */
  categories: query(async (req) => {
    const all = req.query.all === "1" && (await getCurrentUser())?.role === "admin";
    return service.categories(all);
  }),
  shelters: query(() => service.shelterOptions()),
};
