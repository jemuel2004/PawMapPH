import type { NextFunction, Request, Response } from "express";
import { runInRequest } from "@/lib/request";

/** Makes the request available to services (session, audit) for its whole lifetime. */
export function requestContext(req: Request, res: Response, next: NextFunction) {
  runInRequest(req, res, next);
}
