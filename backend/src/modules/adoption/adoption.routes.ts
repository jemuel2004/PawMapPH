import { Router } from "express";
import { allow } from "@/middleware/auth";
import { adoptionController as c } from "./adoption.controller";

export const adoptionRoutes = Router();

adoptionRoutes.post("/adoption/applications", allow("client"), c.submitApplication);
adoptionRoutes.post("/adoption/applications/:id/withdraw", allow("client"), c.withdrawApplication);
adoptionRoutes.post("/admin/adoption/listings/:id/status", allow("admin"), c.adminSetListingStatus);
adoptionRoutes.get("/adoption/listings/:id", c.listingById);
adoptionRoutes.get("/adoption/listings", c.listings);
adoptionRoutes.get("/admin/adoptions", allow("admin"), c.adminOverview);
