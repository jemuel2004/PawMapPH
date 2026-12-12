import { Router } from "express";
import { permit } from "@/middleware/auth";
import { duplicatesController as c } from "./duplicates.controller";

export const duplicatesRoutes = Router();

// The list and the decision are further limited to the kinds of records someone works on.
duplicatesRoutes.get("/admin/duplicates", permit("records.view", "rescues.view"), c.adminList);
duplicatesRoutes.post("/admin/duplicates/resolve", permit("records.approve", "rescues.approve"), c.resolve);
