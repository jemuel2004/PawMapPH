import { Router } from "express";
import { permit, signedIn } from "@/middleware/auth";
import { adoptionController as c } from "./adoption.controller";

export const adoptionRoutes = Router();

adoptionRoutes.get("/adoption/listings", c.listings);
adoptionRoutes.get("/adoption/listings/:id", c.listingById);
adoptionRoutes.post("/adoption/applications", permit("adopting.create"), c.submitApplication);
adoptionRoutes.post("/adoption/applications/:id/withdraw", signedIn, c.withdrawApplication);
adoptionRoutes.get("/admin/adoptions", permit("adoptions.view"), c.adminOverview);
adoptionRoutes.post("/admin/adoption/listings/:id/status", permit("adoptions.approve"), c.adminSetListingStatus);
