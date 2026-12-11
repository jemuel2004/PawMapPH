import { requireUser } from "@/lib/auth";
import { action, body, parseBody, uuidParam, query, queryRecord, intParam } from "@/utils/handlers";
import * as service from "./directory.service";
import { linkManagerBody, verificationBody } from "./directory.validation";

export const directoryController = {
  saveShelter: action((req) => service.saveShelter(body(req))),
  setShelterVerification: action((req) => {
    const { status, note } = parseBody(verificationBody, req, "Choose a valid verification status");
    return service.setShelterVerification(uuidParam(req), status, note);
  }),
  linkShelterManager: action((req) => service.linkShelterManager(uuidParam(req), parseBody(linkManagerBody, req, "Enter an email address").email)),
  unlinkShelterManager: action((req) => service.unlinkShelterManager(uuidParam(req, "userId"))),
  saveService: action((req) => service.saveService(body(req))),
  setServiceVerification: action((req) => service.setServiceVerification(body(req))),
  locator: query((req) => service.locator(queryRecord(req))),
  shelterBySlug: query((req) => service.shelterBySlug(String(req.params.slug))),
  serviceBySlug: query((req) => service.serviceBySlug(String(req.params.slug))),
  adminShelters: query((req) => service.adminShelters(queryRecord(req))),
  adminShelter: query(async (req) => service.adminShelter(uuidParam(req), await requireUser())),
  adminServices: query((req) => service.adminServices(queryRecord(req))),
  adminService: query(async (req) => service.adminService(intParam(req), await requireUser())),
};
