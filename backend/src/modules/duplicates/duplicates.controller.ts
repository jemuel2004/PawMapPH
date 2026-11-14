import { action, body, query, queryRecord } from "@/utils/handlers";
import * as service from "./duplicates.service";

export const duplicatesController = {
  resolve: action((req) => service.resolveDuplicates(body(req))),
  adminList: query((req) => service.adminList(queryRecord(req))),
};
