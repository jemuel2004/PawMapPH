import { action, body, query, queryRecord } from "@/utils/handlers";
import * as service from "./feedback.service";

export const feedbackController = {
  submit: action((req) => service.submitFeedback(body(req))),
  respond: action((req) => service.respondToFeedback(body(req))),
  adminList: query((req) => service.adminList(queryRecord(req))),
};
