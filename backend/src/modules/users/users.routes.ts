import { Router } from "express";
import { allow } from "@/middleware/auth";
import { usersController as c } from "./users.controller";

export const usersRoutes = Router();
const admin = allow("admin");

usersRoutes.post("/admin/users", admin, c.create);
usersRoutes.put("/admin/users", admin, c.updateDetails);
usersRoutes.post("/admin/users/:id/role", admin, c.changeRole);
usersRoutes.post("/admin/users/:id/status", admin, c.setStatus);
usersRoutes.post("/admin/users/:id/reset-password", admin, c.resetPassword);
usersRoutes.post("/admin/users/:id/sensitive-access", admin, c.setSensitiveAccess);
usersRoutes.get("/admin/users", allow("admin"), c.adminList);
usersRoutes.get("/admin/users/:id", allow("admin"), c.adminUser);
