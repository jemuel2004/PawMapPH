import { Router } from "express";
import { allow, shelterManager } from "@/middleware/auth";
import { shelterController as c } from "./shelter.controller";

export const shelterRoutes = Router();

// Registration is for managers who don't have a shelter yet.
shelterRoutes.post("/shelter/register", allow("shelter_manager"), c.register);
shelterRoutes.put("/shelter/profile", shelterManager, c.updateProfile);
shelterRoutes.put("/shelter/capacity", shelterManager, c.updateCapacity);
shelterRoutes.post("/shelter/animals", shelterManager, c.saveAnimal);
shelterRoutes.post("/shelter/animals/status", shelterManager, c.setAnimalStatus);
shelterRoutes.post("/shelter/listings", shelterManager, c.saveListing);
shelterRoutes.post("/shelter/listings/:id/status", shelterManager, c.setListingStatus);
shelterRoutes.post("/shelter/applications/status", shelterManager, c.updateApplication);
shelterRoutes.post("/shelter/applications/notes", shelterManager, c.saveApplicationNotes);
shelterRoutes.post("/shelter/adoptions", shelterManager, c.recordAdoption);
shelterRoutes.post("/shelter/adoptions/followups", shelterManager, c.addFollowup);
shelterRoutes.get("/shelter/dashboard", c.dashboard);
shelterRoutes.get("/shelter/animals", c.animals);
shelterRoutes.get("/shelter/animals/:id", c.animal);
shelterRoutes.get("/shelter/listings", c.listings);
shelterRoutes.get("/shelter/adoptions", c.adoptions);
shelterRoutes.get("/shelter/adoptions/:id", c.adoption);
shelterRoutes.get("/shelter/applications", c.applications);
shelterRoutes.get("/shelter/applications/:id", c.application);
shelterRoutes.get("/shelter/capacity", c.capacity);
shelterRoutes.get("/shelter/listings/:id", c.listing);
shelterRoutes.get("/shelter/listable-animals", c.listableAnimals);
shelterRoutes.get("/shelter/profile", c.profile);
