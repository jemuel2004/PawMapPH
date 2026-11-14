import { action, body, intParam, parseBody, query, queryRecord } from "@/utils/handlers";
import * as service from "./rescues.service";
import { cancelBody, mergeBody } from "./rescues.validation";

export const rescuesController = {
  submit: action((req) => service.submitRescueReport(body(req))),
  cancel: action((req) => service.cancelRescueReport(intParam(req), parseBody(cancelBody, req).reason)),
  addNote: action((req) => service.addRescueNote(body(req))),
  review: action((req) => service.reviewRescueReport(body(req))),
  assign: action((req) => service.assignRescuer(body(req))),
  setStatus: action((req) => service.adminSetRescueStatus(body(req))),
  merge: action((req) => service.markRescueDuplicate(intParam(req), parseBody(mergeBody, req, "Choose the original report").originalId)),
  rescuerRespond: action((req) => service.rescuerRespond(body(req))),
  rescuerResolve: action((req) => service.rescuerResolve(body(req))),
  adminList: query((req) => service.adminList(queryRecord(req))),
  adminCase: query((req) => service.adminCase(intParam(req))),
};
