import { Router } from "express";
import { permit, signedIn } from "@/middleware/auth";
import { lostfoundController as c } from "./lostfound.controller";

export const lostfoundRoutes = Router();

lostfoundRoutes.get("/lost-found", c.list);
lostfoundRoutes.get("/lost-found/:id", c.detail);
lostfoundRoutes.post("/lost-found", permit("posts.create"), c.create);
lostfoundRoutes.post("/lost-found/contact", permit("posts.create"), c.contact);
lostfoundRoutes.post("/lost-found/:id/close", signedIn, c.close);
lostfoundRoutes.get("/admin/lost-found", permit("lostfound.view"), c.adminList);
lostfoundRoutes.post("/admin/lost-found/moderate", permit("lostfound.approve"), c.moderate);
