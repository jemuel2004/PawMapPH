import { Router } from "express";
import { permit } from "@/middleware/auth";
import { lookupsController as c } from "./lookups.controller";

export const lookupsRoutes = Router();

lookupsRoutes.get("/lookups/categories", c.categories);
lookupsRoutes.get("/lookups/shelters", permit("users.create", "users.edit"), c.shelters);
