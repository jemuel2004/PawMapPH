import { Router } from "express";
import { authController as c } from "./auth.controller";

export const authRoutes = Router();

authRoutes.post("/auth/login", c.login);
authRoutes.post("/auth/register", c.register);
authRoutes.post("/auth/logout", c.logout);
authRoutes.get("/auth/me", c.me);
