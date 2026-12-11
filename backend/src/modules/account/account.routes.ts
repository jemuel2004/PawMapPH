import { Router } from "express";
import { signedIn } from "@/middleware/auth";
import { accountController as c } from "./account.controller";

export const accountRoutes = Router();

accountRoutes.patch("/account/profile", signedIn, c.updateProfile);
accountRoutes.post("/account/password", signedIn, c.changePassword);
accountRoutes.post("/account/email", signedIn, c.changeEmail);
accountRoutes.post("/account/email/confirm", signedIn, c.confirmEmail);
accountRoutes.post("/account/two-factor", signedIn, c.startTwoFactor);
accountRoutes.post("/account/two-factor/confirm", signedIn, c.confirmTwoFactor);
accountRoutes.delete("/account/two-factor", signedIn, c.turnOffTwoFactor);
accountRoutes.post("/account/code/resend", signedIn, c.resendCode);
accountRoutes.post("/account/photo", signedIn, c.uploadPhoto);
accountRoutes.delete("/account/photo", signedIn, c.removePhoto);
accountRoutes.post("/account/sessions/sign-out-others", signedIn, c.signOutOtherDevices);
accountRoutes.post("/notifications/read-all", signedIn, c.markAllNotificationsRead);
accountRoutes.delete("/notifications/read", signedIn, c.deleteReadNotifications);
accountRoutes.get("/account/overview", c.overview);
accountRoutes.get("/account/applications", c.applications);
accountRoutes.get("/account/feedback", c.feedback);
accountRoutes.get("/account/lost-found", c.lostFound);
accountRoutes.get("/account/profile", c.profile);
accountRoutes.get("/account/reports", c.reports);
accountRoutes.get("/account/reports/:id", c.report);
