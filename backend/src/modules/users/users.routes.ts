import { Router } from "express";
import { allow, permit } from "@/middleware/auth";
import { usersController as c } from "./users.controller";

export const usersRoutes = Router();

// Staff may change community accounts only; the service refuses administrators and staff.
usersRoutes.get("/admin/users", permit("users.view"), c.adminList);
usersRoutes.get("/admin/users/:id", permit("users.view"), c.adminUser);
usersRoutes.post("/admin/users", permit("users.create"), c.create);
usersRoutes.put("/admin/users", permit("users.edit"), c.updateDetails);
usersRoutes.post("/admin/users/:id/role", permit("users.edit"), c.changeRole);
usersRoutes.post("/admin/users/:id/status", permit("users.manage"), c.setStatus);
usersRoutes.post("/admin/users/:id/reset-password", permit("users.manage"), c.resetPassword);
usersRoutes.post("/admin/users/:id/sensitive-access", allow("admin"), c.setSensitiveAccess);
