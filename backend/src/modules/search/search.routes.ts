import { Router } from "express";
import { searchController as c } from "./search.controller";

export const searchRoutes = Router();

searchRoutes.get("/search", c.search);
