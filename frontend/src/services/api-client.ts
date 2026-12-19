import "server-only";
import { headers } from "next/headers";
import { forbidden, notFound, redirect } from "next/navigation";
import { NO_ANSWER } from "@/utils/no-answer";

/**
 * Server-side client for the AniMap API. Pages and server actions call the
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

/**
 * How long to wait for an answer. On Render's free plan the API sleeps after 15 quiet minutes, and its host
 * holds the next request until it's awake again, about a minute later; this leaves room for that.
 * (The API itself gives up on a slow database query after 30 seconds.)
 */
export const ANSWER_TIMEOUT_MS = 100_000;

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
    signal: AbortSignal.timeout(ANSWER_TIMEOUT_MS),
  });
}

/** The API is asleep, restarting or offline. The error screen waits for it and then loads the page again (error-view.tsx). */
class NoAnswerError extends ApiError {
  digest = NO_ANSWER;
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
      ? new NoAnswerError(504, "AniMap is taking too long to answer. Please try again in a moment.", "timeout")
      : new NoAnswerError(503, "The AniMap server can't be reached right now. Please try again in a moment.", "unreachable");
  }

  let body: { error?: string; code?: string };
  try {
    body = JSON.parse(text, reviveDates);
  } catch {
    // Not JSON, so not from the API: its host answered for it, with a "waking up" page or an error of its own.
    throw new NoAnswerError(503, `The API's host answered instead of the API (${res.status}).`, "unreachable");
  }
  if (res.ok) return body as T;
  // The API is up, but its database is still starting.
  if (body.code === "unavailable") throw new NoAnswerError(res.status, body.error ?? "", body.code);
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
