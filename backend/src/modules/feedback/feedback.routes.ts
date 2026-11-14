import { Router } from "express";
import { allow, signedIn } from "@/middleware/auth";
import { feedbackController as c } from "./feedback.controller";

export const feedbackRoutes = Router();

feedbackRoutes.post("/feedback", signedIn, c.submit);
feedbackRoutes.post("/admin/feedback/respond", allow("admin"), c.respond);
feedbackRoutes.get("/admin/feedback", allow("admin"), c.adminList);
