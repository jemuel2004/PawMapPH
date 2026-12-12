import { Router } from "express";
import { allow, permit } from "@/middleware/auth";
import { rolesController as c } from "./roles.controller";

export const rolesRoutes = Router();
// Roles decide what everyone else can do, so only administrators change them.
const admin = allow("admin");

rolesRoutes.get("/admin/roles", admin, c.list);
rolesRoutes.get("/admin/roles/:id", admin, c.detail);
rolesRoutes.post("/admin/roles", admin, c.create);
rolesRoutes.put("/admin/roles/:id", admin, c.update);
rolesRoutes.delete("/admin/roles/:id", admin, c.remove);
// For the role picker on account pages.
rolesRoutes.get("/lookups/roles", permit("users.create", "users.edit"), c.assignable);
