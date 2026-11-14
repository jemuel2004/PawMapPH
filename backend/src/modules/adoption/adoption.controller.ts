import { getCurrentUser } from "@/lib/auth";
import { action, body, intParam, parseBody, query, queryRecord } from "@/utils/handlers";
import * as service from "./adoption.service";
import { listingStatusBody } from "./adoption.validation";

export const adoptionController = {
  listingById: query(async (req) => service.listingById(intParam(req), await getCurrentUser())),
  submitApplication: action((req) => service.submitApplication(body(req))),
  withdrawApplication: action((req) => service.withdrawApplication(intParam(req))),
  adminSetListingStatus: action((req) => {
    const { status, reason } = parseBody(listingStatusBody, req, "Choose a valid listing status");
    return service.adminSetListingStatus(intParam(req), status, reason);
  }),
  listings: query((req) => service.listings(queryRecord(req))),
  adminOverview: query((req) => service.adminOverview(queryRecord(req))),
};
