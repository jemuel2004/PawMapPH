import { AsyncLocalStorage } from "node:async_hooks";
import type { Request, Response } from "express";
import type { SessionUser } from "@pawmap/shared/types";

/**
 * Per-request state, available to any code running for the request without
 * passing it through every call: the Express request and response, and the
 * signed-in user once loaded. Background jobs and scripts run outside it.
 */
type RequestState = { req: Request; res: Response; user?: Promise<SessionUser | null> };

const storage = new AsyncLocalStorage<RequestState>();

export function runInRequest(req: Request, res: Response, fn: () => void) {
  storage.run({ req, res }, fn);
}

/** The current request's state, or undefined outside a request. */
export function requestState() {
  return storage.getStore();
}

function current() {
  const state = storage.getStore();
  if (!state) throw new Error("Called outside an HTTP request");
  return state;
}

/** Incoming request headers (as a Fetch Headers object). */
export async function headers(): Promise<Headers> {
  const h = new Headers();
  for (const [key, value] of Object.entries(current().req.headers)) {
    if (typeof value === "string") h.set(key, value);
    else if (Array.isArray(value)) h.set(key, value.join(", "));
  }
  return h;
}

type CookieOptions = { httpOnly?: boolean; sameSite?: "lax" | "strict" | "none"; secure?: boolean; path?: string; expires?: Date };

/** Read and write cookies for the current request. */
export async function cookies() {
  const { req, res } = current();
  const jar = (req.cookies ?? {}) as Record<string, string>;
  return {
    get(name: string) {
      return jar[name] === undefined ? undefined : { name, value: jar[name] };
    },
    set(name: string, value: string, options: CookieOptions = {}) {
      res.cookie(name, value, options);
    },
    delete(name: string) {
      res.clearCookie(name, { path: "/" });
    },
  };
}

/**
 * The client's IP address. Express derives it from X-Forwarded-For when the
 * request came through a trusted proxy (the frontend or a load balancer).
 */
export function requestIp(): string | null {
  const ip = storage.getStore()?.req.ip;
  if (!ip) return null;
  // inet rejects zone ids and bracketed IPv6.
  return ip.replace(/^\[|\]$/g, "").replace(/%.*$/, "").replace(/^::ffff:/, "") || null;
}

export function requestUserAgent(): string | null {
  return storage.getStore()?.req.get("user-agent")?.slice(0, 300) ?? null;
}
