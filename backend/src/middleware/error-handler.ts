import type { NextFunction, Request, Response } from "express";
import { HttpError } from "@/utils/http-error";

/** Unknown /api paths. */
export function notFoundHandler(req: Request, res: Response) {
  res.status(404).json({ error: `No API endpoint at ${req.method} ${req.path}`, code: "not_found" });
}

/** Turns thrown errors into JSON. Details of unexpected errors stay in the server log. */
export function errorHandler(err: unknown, req: Request, res: Response, _next: NextFunction) {
  if (err instanceof HttpError) {
    res.status(err.status).json({ error: err.message, code: err.code });
    return;
  }
  const status = (err as { status?: number; type?: string }).status;
  if (status === 413 || (err as { type?: string }).type === "entity.too.large") {
    res.status(413).json({ error: "The request is too large.", code: "too_large" });
    return;
  }
  if ((err as { type?: string }).type === "entity.parse.failed") {
    res.status(400).json({ error: "The request body isn't valid JSON.", code: "bad_json" });
    return;
  }
  console.error(`[api] ${req.method} ${req.originalUrl} failed:`, err);
  if (res.headersSent) {
    res.end();
    return;
  }
  res.status(500).json({ error: "Something went wrong on our side. Please try again.", code: "server_error" });
}
