import "server-only";
import { headers } from "next/headers";
import { forbidden, notFound, redirect } from "next/navigation";

/**
 * Server-side client for the PawMap API. Pages and server actions call the
 * backend directly (BACKEND_URL) and pass along the visitor's session cookie,
 * IP and browser so the API sees the same person the page does.
 */
export const BACKEND_URL = (process.env.BACKEND_URL ?? "http://127.0.0.1:4000").replace(/\/$/, "");

// JSON has no dates; the API sends ISO strings and we turn them back into Date objects.
const ISO_DATE = /^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}:\d{2}(?:\.\d+)?(?:Z|[+-]\d{2}:\d{2})$/;
export const reviveDates = (_key: string, value: unknown) => (typeof value === "string" && ISO_DATE.test(value) ? new Date(value) : value);

export class ApiError extends Error {
  constructor(
    public status: number,
    message: string,
    public code?: string,
  ) {
    super(message);
  }
}

/** What the API needs to know about the visitor. A hosting proxy adds the city and country; sign-in alerts use them. */
const VISITOR_HEADERS = ["cookie", "user-agent", "x-forwarded-for", "accept-language", "cf-ipcity", "cf-ipcountry", "x-vercel-ip-city", "x-vercel-ip-country"];

/** Headers that identify the visitor to the API. */
export async function forwardedHeaders(extra?: Record<string, string>) {
  const incoming = await headers();
  const h = new Headers(extra);
  h.set("accept", "application/json");
  for (const name of VISITOR_HEADERS) {
    const value = incoming.get(name);
    if (value) h.set(name, value);
  }
  return h;
}

/** How long to wait for an answer. The API itself gives up on a slow database query after 30 seconds. */
const READ_TIMEOUT_MS = 40_000;
const WRITE_TIMEOUT_MS = 60_000;

/** The API took too long, so nobody knows how far it got. */
export const timedOut = (err: unknown) => err instanceof Error && err.name === "TimeoutError";
/** The request never reached the API, so it can't have changed anything. */
export const neverArrived = (err: unknown) =>
  /^(ECONNREFUSED|ENOTFOUND|EAI_AGAIN|EHOSTUNREACH|UND_ERR_CONNECT_TIMEOUT)$/.test(String((err as { cause?: { code?: string } })?.cause?.code));

export async function apiFetch(path: string, init: { method?: string; body?: unknown } = {}) {
  const hasBody = init.body !== undefined;
  return fetch(`${BACKEND_URL}${path}`, {
    method: init.method ?? "GET",
    headers: await forwardedHeaders(hasBody ? { "content-type": "application/json" } : undefined),
    body: hasBody ? JSON.stringify(init.body) : undefined,
    cache: "no-store",
    signal: AbortSignal.timeout(init.method ? WRITE_TIMEOUT_MS : READ_TIMEOUT_MS),
  });
}

/**
 * Fetches the data a page needs. Sends the visitor to sign-in, the 403 page,
 * the 404 page or shelter setup when the API says so; other failures throw
 * and reach the page's error boundary.
 */
export async function api<T>(path: string): Promise<T> {
  let res: Response;
  let text: string;
  try {
    res = await apiFetch(path);
    text = await res.text();
  } catch (err) {
    throw timedOut(err)
      ? new ApiError(504, "PawMap is taking too long to answer. Please try again in a moment.", "timeout")
      : new ApiError(503, "The PawMap server can't be reached right now. Please try again in a moment.", "unreachable");
  }
  if (res.ok) return JSON.parse(text, reviveDates) as T;

  let body: { error?: string; code?: string } = {};
  try {
    body = JSON.parse(text);
  } catch {
    // not JSON
  }
  if (res.status === 401) {
    const here = (await headers()).get("x-pathname") ?? "/";
    redirect(`/login?next=${encodeURIComponent(here)}`);
  }
  if (res.status === 403) forbidden();
  if (res.status === 404) notFound();
  if (res.status === 409 && body.code === "shelter_setup_required") redirect("/shelter/setup");
  throw new ApiError(res.status, body.error ?? `The server answered ${res.status}.`, body.code);
}

/** Builds "?a=1&b=2" from a page's searchParams, skipping empty values. */
export function qs(params: Record<string, string | string[] | number | undefined | null>) {
  const s = new URLSearchParams();
  for (const [k, v] of Object.entries(params)) {
    if (v === undefined || v === null || v === "") continue;
    s.set(k, Array.isArray(v) ? v[0] : String(v));
  }
  const out = s.toString();
  return out ? `?${out}` : "";
}
