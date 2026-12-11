import { AsyncLocalStorage } from "node:async_hooks";
import { BlockList, isIP } from "node:net";
import type { Request, Response } from "express";
import type { SessionUser } from "@pawmap/shared/types";
import { env } from "@/config/environment";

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
  // inet rejects zone ids, bracketed IPv6 and anything else a proxy header might carry.
  const clean = ip.replace(/^\[|\]$/g, "").replace(/%.*$/, "").replace(/^::ffff:(?=\d+\.)/i, "");
  return isIP(clean) ? clean : null;
}

export function requestUserAgent(): string | null {
  return storage.getStore()?.req.get("user-agent")?.slice(0, 300) ?? null;
}

const LOCAL_NETWORKS = new BlockList();
for (const [net, bits] of [["10.0.0.0", 8], ["172.16.0.0", 12], ["192.168.0.0", 16], ["127.0.0.0", 8], ["169.254.0.0", 16], ["100.64.0.0", 10]] as const) {
  LOCAL_NETWORKS.addSubnet(net, bits, "ipv4");
}
for (const [net, bits] of [["::1", 128], ["fc00::", 7], ["fe80::", 10]] as const) LOCAL_NETWORKS.addSubnet(net, bits, "ipv6");

/** False for addresses inside a home, office or server network, which tell the reader nothing. */
export function isPublicIp(ip: string | null): ip is string {
  return ip !== null && isIP(ip) !== 0 && !LOCAL_NETWORKS.check(ip, isIP(ip) === 6 ? "ipv6" : "ipv4");
}

const LOCATION_HEADER_NAMES = {
  cloudflare: { city: "cf-ipcity", country: "cf-ipcountry" },
  vercel: { city: "x-vercel-ip-city", country: "x-vercel-ip-country" },
} as const;

/**
 * Roughly where the visitor is ("Makati City, Philippines"), from the proxy named in
 * LOCATION_HEADERS. Null without one: PawMap doesn't send visitors' addresses to a lookup service.
 */
export function requestLocation(): string | null {
  const req = storage.getStore()?.req;
  if (!req || !env.LOCATION_HEADERS) return null;
  const names = LOCATION_HEADER_NAMES[env.LOCATION_HEADERS];
  const read = (name: string) => {
    const raw = req.get(name);
    if (!raw) return null;
    try {
      return decodeURIComponent(raw).slice(0, 80);
    } catch {
      return raw.slice(0, 80);
    }
  };
  const code = read(names.country);
  let country = code;
  if (code && /^[A-Z]{2}$/.test(code)) country = new Intl.DisplayNames(["en"], { type: "region" }).of(code) ?? code;
  return [read(names.city), country].filter(Boolean).join(", ") || null;
}
