import { Router } from "express";
import { allow, signedIn } from "@/middleware/auth";
import { lostfoundController as c } from "./lostfound.controller";

export const lostfoundRoutes = Router();

lostfoundRoutes.post("/lost-found", signedIn, c.create);
lostfoundRoutes.post("/lost-found/contact", signedIn, c.contact);
lostfoundRoutes.post("/lost-found/:id/close", signedIn, c.close);
lostfoundRoutes.post("/admin/lost-found/moderate", allow("admin"), c.moderate);
lostfoundRoutes.get("/lost-found/:id", c.detail);
lostfoundRoutes.get("/lost-found", c.list);
lostfoundRoutes.get("/admin/lost-found", allow("admin"), c.adminList);
