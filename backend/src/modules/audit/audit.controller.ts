import * as service from "./audit.service";
import { query, queryRecord } from "@/utils/handlers";

export const auditController = {
  adminList: query((req) => service.adminList(queryRecord(req))),
};
