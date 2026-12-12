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
  if (res.headersSent) {
    console.error(`[api] ${req.method} ${req.originalUrl} failed:`, err);
    res.end();
    return;
  }
  const code = String((err as { code?: unknown }).code ?? "");
  // PostgreSQL class 22: a value that isn't what it should be, such as a broken id in an address.
  if (/^22[0-9A-Z]{3}$/.test(code)) {
    console.warn(`[api] ${req.method} ${req.originalUrl} had a value the database can't read: ${(err as Error).message}`);
    res.status(400).json({ error: "Part of this address isn't valid.", code: "invalid_value" });
    return;
  }
  console.error(`[api] ${req.method} ${req.originalUrl} failed:`, err);
  // The database stopped a statement that ran too long (see config/database.ts).
  if (code === "57014") {
    res.status(503).json({ error: "This is taking too long. Try fewer filters or a shorter period, or try again in a moment.", code: "timeout" });
    return;
  }
  // The database is restarting or can't be reached.
  if (/^(57P0[123]|08\d{3}|ECONNREFUSED|ECONNRESET|CONNECT_TIMEOUT|CONNECTION_(CLOSED|ENDED|DESTROYED))$/.test(code)) {
    res.status(503).setHeader("Retry-After", "10").json({ error: "PawMap PH is restarting. Please try again in a moment.", code: "unavailable" });
    return;
  }
  res.status(500).json({ error: "Something went wrong on our side. Please try again.", code: "server_error" });
}
