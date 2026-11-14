import { Router } from "express";
import { allow } from "@/middleware/auth";
import { lookupsController as c } from "./lookups.controller";

export const lookupsRoutes = Router();

lookupsRoutes.get("/lookups/categories", c.categories);
lookupsRoutes.get("/lookups/shelters", allow("admin"), c.shelters);
