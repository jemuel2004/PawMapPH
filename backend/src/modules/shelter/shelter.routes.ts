import { Router } from "express";
import { permit, shelterManager } from "@/middleware/auth";
import { shelterController as c } from "./shelter.controller";

export const shelterRoutes = Router();

// Registration is for managers who don't have a shelter yet. Everything else works on the
// manager's own shelter only.
shelterRoutes.post("/shelter/register", permit("shelter.edit"), c.register);
shelterRoutes.get("/shelter/dashboard", shelterManager(), c.dashboard);
shelterRoutes.get("/shelter/profile", shelterManager(), c.profile);
shelterRoutes.put("/shelter/profile", shelterManager("shelter.edit"), c.updateProfile);
shelterRoutes.get("/shelter/capacity", shelterManager(), c.capacity);
shelterRoutes.put("/shelter/capacity", shelterManager("shelter.edit"), c.updateCapacity);

shelterRoutes.get("/shelter/animals", shelterManager("shelter_animals.view"), c.animals);
shelterRoutes.get("/shelter/animals/:id", shelterManager("shelter_animals.view"), c.animal);
shelterRoutes.post("/shelter/animals", shelterManager("shelter_animals.create", "shelter_animals.edit"), c.saveAnimal);
shelterRoutes.post("/shelter/animals/status", shelterManager("shelter_animals.edit"), c.setAnimalStatus);

shelterRoutes.get("/shelter/listings", shelterManager("shelter_listings.view"), c.listings);
shelterRoutes.get("/shelter/listings/:id", shelterManager("shelter_listings.view"), c.listing);
shelterRoutes.get("/shelter/listable-animals", shelterManager("shelter_listings.create"), c.listableAnimals);
shelterRoutes.post("/shelter/listings", shelterManager("shelter_listings.create", "shelter_listings.edit"), c.saveListing);
shelterRoutes.post("/shelter/listings/:id/status", shelterManager("shelter_listings.edit"), c.setListingStatus);

shelterRoutes.get("/shelter/applications", shelterManager("shelter_applications.view"), c.applications);
shelterRoutes.get("/shelter/applications/:id", shelterManager("shelter_applications.view"), c.application);
shelterRoutes.post("/shelter/applications/status", shelterManager("shelter_applications.approve"), c.updateApplication);
shelterRoutes.post("/shelter/applications/notes", shelterManager("shelter_applications.approve"), c.saveApplicationNotes);

shelterRoutes.get("/shelter/adoptions", shelterManager("shelter_adoptions.view"), c.adoptions);
shelterRoutes.get("/shelter/adoptions/:id", shelterManager("shelter_adoptions.view"), c.adoption);
shelterRoutes.post("/shelter/adoptions", shelterManager("shelter_adoptions.create"), c.recordAdoption);
shelterRoutes.post("/shelter/adoptions/followups", shelterManager("shelter_adoptions.create"), c.addFollowup);
