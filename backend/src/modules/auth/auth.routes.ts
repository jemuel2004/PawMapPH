import { Router } from "express";
import { authController as c } from "./auth.controller";

export const authRoutes = Router();

authRoutes.post("/auth/login", c.login);
authRoutes.post("/auth/register", c.register);
authRoutes.post("/auth/logout", c.logout);
authRoutes.get("/auth/me", c.me);
// Second step of signing in: a code sent by email.
authRoutes.get("/auth/challenge", c.challenge);
authRoutes.post("/auth/verify", c.verify);
authRoutes.post("/auth/resend", c.resend);
authRoutes.post("/auth/cancel", c.cancel);
