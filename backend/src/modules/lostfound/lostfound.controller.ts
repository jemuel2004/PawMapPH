import { getCurrentUser } from "@/lib/auth";
import { action, body, intParam, parseBody, query, queryRecord } from "@/utils/handlers";
import * as service from "./lostfound.service";
import { closeBody } from "./lostfound.validation";

export const lostfoundController = {
  detail: query(async (req) => service.detail(intParam(req), await getCurrentUser())),
  create: action((req) => service.createLostFoundReport(body(req))),
  close: action((req) => service.closeLostFoundReport(intParam(req), parseBody(closeBody, req, "Choose reunited or closed").outcome)),
  contact: action((req) => service.sendLostFoundContact(body(req))),
  moderate: action((req) => service.moderateLostFound(body(req))),
  list: query((req) => service.list(queryRecord(req))),
  adminList: query((req) => service.adminList(queryRecord(req))),
};
