import type { Request, Response } from "express";
import type { z } from "zod";
import { Refusal, type ActionResult } from "@pawmap/shared/action";
import { badRequest } from "@/utils/http-error";

/**
 * Controller wrappers. `action` handlers change data and answer with an
 * ActionResult ({ ok, message, fieldErrors, data, redirect }), which the
 * frontend shows as a toast and field errors. `query` handlers answer with the
 * data a screen needs.
 */
export function action<T>(fn: (req: Request, res: Response) => Promise<ActionResult<T>>) {
  return async (req: Request, res: Response) => {
    const result = await fn(req, res).catch((err): ActionResult<T> => {
      if (err instanceof Refusal) return err.result;
      throw err;
    });
    if (!result.ok && result.retryAfter) res.setHeader("Retry-After", String(result.retryAfter));
    res.status(result.ok ? 200 : result.retryAfter ? 429 : result.code === "conflict" ? 409 : result.fieldErrors ? 422 : 400).json(result);
  };
}

export function query<T>(fn: (req: Request, res: Response) => Promise<T>) {
  return async (req: Request, res: Response) => {
    res.json(await fn(req, res));
  };
}

/** The JSON body as a plain object (forms are sent as JSON by the frontend). */
export function body(req: Request): Record<string, unknown> {
  return req.body && typeof req.body === "object" ? (req.body as Record<string, unknown>) : {};
}

/** A positive integer route parameter, or 0 (which no row has) when it isn't one. */
export function intParam(req: Request, name = "id"): number {
  const v = Number(req.params[name]);
  return Number.isInteger(v) && v > 0 && v <= 2_147_483_647 ? v : 0;
}

/** Query string as URLSearchParams (first value of repeated keys). */
export function searchParams(req: Request): URLSearchParams {
  return new URL(req.originalUrl, "http://api.local").searchParams;
}

/** Query string as a plain record, the shape the list helpers expect. */
export function queryRecord(req: Request): Record<string, string | undefined> {
  return Object.fromEntries(searchParams(req).entries());
}

/** Validates the query string with a zod schema, answering 400 with `message` when it doesn't fit. */
export function parseQuery<S extends z.ZodType>(schema: S, req: Request, message = "Invalid request"): z.infer<S> {
  const result = schema.safeParse(queryRecord(req));
  if (!result.success) throw badRequest(message);
  return result.data;
}

/** Validates the JSON body with a zod schema, answering 400 with `message` when it doesn't fit. */
export function parseBody<S extends z.ZodType>(schema: S, req: Request, message = "Invalid request"): z.infer<S> {
  const result = schema.safeParse(body(req));
  if (!result.success) throw badRequest(message);
  return result.data;
}

/** A UUID route parameter (400 when malformed). */
export function uuidParam(req: Request, name = "id"): string {
  const v = String(req.params[name] ?? "");
  if (!/^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i.test(v)) throw badRequest("Invalid id");
  return v;
}
