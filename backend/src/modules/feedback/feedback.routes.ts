import { Router } from "express";
import { permit } from "@/middleware/auth";
import { feedbackController as c } from "./feedback.controller";

export const feedbackRoutes = Router();

feedbackRoutes.post("/feedback", permit("corrections.create"), c.submit);
feedbackRoutes.get("/admin/feedback", permit("feedback.view"), c.adminList);
feedbackRoutes.post("/admin/feedback/respond", permit("feedback.edit"), c.respond);
