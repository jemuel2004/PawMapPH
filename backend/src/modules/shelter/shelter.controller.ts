import { action, body, intParam, parseBody, query, queryRecord } from "@/utils/handlers";
import * as service from "./shelter.service";
import { listingStatusBody } from "./shelter.validation";
import { requireShelterManager } from "@/lib/auth";

export const shelterController = {
  register: action((req) => service.registerShelter(body(req))),
  updateProfile: action((req) => service.updateShelterProfile(body(req))),
  updateCapacity: action((req) => service.updateCapacity(body(req))),
  saveAnimal: action((req) => service.saveAnimal(body(req))),
  setAnimalStatus: action((req) => service.setAnimalStatus(body(req))),
  saveListing: action((req) => service.saveListing(body(req))),
  setListingStatus: action((req) => service.setListingStatus(intParam(req), parseBody(listingStatusBody, req, "Choose a valid listing status").status)),
  updateApplication: action((req) => service.updateApplication(body(req))),
  saveApplicationNotes: action((req) => service.saveApplicationNotes(body(req))),
  recordAdoption: action((req) => service.recordAdoption(body(req))),
  addFollowup: action((req) => service.addFollowup(body(req))),
  dashboard: query(async () => service.dashboard(await requireShelterManager())),
  animals: query(async (req) => service.animals(await requireShelterManager(), queryRecord(req))),
  animal: query(async (req) => service.animal(await requireShelterManager(), intParam(req))),
  listings: query(async (req) => service.listings(await requireShelterManager(), String(req.query.status ?? ""))),
  adoptions: query(async (req) => service.adoptions(await requireShelterManager(), queryRecord(req))),
  adoption: query(async (req) => service.adoption(await requireShelterManager(), intParam(req))),
  applications: query(async (req) => service.applications(await requireShelterManager(), queryRecord(req))),
  application: query(async (req) => service.application(await requireShelterManager(), intParam(req))),
  capacity: query(async () => service.capacity(await requireShelterManager())),
  listing: query(async (req) => service.listing(await requireShelterManager(), intParam(req))),
  listableAnimals: query(async () => service.listableAnimals(await requireShelterManager())),
  profile: query(async () => service.profile(await requireShelterManager())),
};
