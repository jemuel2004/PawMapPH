import { action, body, parseBody, query, intParam, queryRecord } from "@/utils/handlers";
import * as service from "./rescuer.service";
import { availabilityBody } from "./rescuer.validation";
import { requireRole } from "@/lib/auth";

export const rescuerController = {
  updateProfile: action((req) => service.updateRescuerProfile(body(req))),
  setAvailability: action((req) => service.setAvailability(parseBody(availabilityBody, req, "Choose a valid status").availability)),
  dashboard: query(async () => service.dashboard(await requireRole("rescuer"))),
  cases: query(async () => service.cases(await requireRole("rescuer"))),
  caseDetail: query(async (req) => service.caseDetail(await requireRole("rescuer"), intParam(req))),
  history: query(async (req) => service.history(await requireRole("rescuer"), queryRecord(req))),
  profilePage: query(async () => service.profilePage(await requireRole("rescuer"))),
};
