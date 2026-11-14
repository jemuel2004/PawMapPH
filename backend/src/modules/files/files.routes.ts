import { Router } from "express";
import { filesController as c } from "./files.controller";

export const filesRoutes = Router();

filesRoutes.post("/uploads", c.upload);
filesRoutes.delete("/uploads/:id", c.removeUpload);
filesRoutes.get("/files/:id", c.download);
