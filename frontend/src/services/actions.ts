import "server-only";
import { refresh } from "next/cache";
import { cookies } from "next/headers";
import { formToObject, type ActionResult } from "@pawmap/shared/action";
import { apiFetch, neverArrived, reviveDates } from "./api-client";

type Input = FormData | Record<string, unknown> | undefined;

/** Applies cookies the API set (sign-in, sign-out) to this site, so they reach the browser. */
async function relayCookies(res: Response) {
  const jar = await cookies();
  for (const header of res.headers.getSetCookie()) {
    const [pair, ...attrs] = header.split(";").map((p) => p.trim());
    const eq = pair.indexOf("=");
    const name = pair.slice(0, eq);
    const value = decodeURIComponent(pair.slice(eq + 1));
    const opts: { httpOnly?: boolean; secure?: boolean; sameSite?: "lax" | "strict" | "none"; path?: string; expires?: Date } = {};
    for (const attr of attrs) {
      const [k, v] = attr.split("=");
      const key = k.toLowerCase();
      if (key === "httponly") opts.httpOnly = true;
      else if (key === "secure") opts.secure = true;
      else if (key === "samesite") opts.sameSite = v.toLowerCase() as "lax";
      else if (key === "path") opts.path = v;
      else if (key === "expires") opts.expires = new Date(v);
    }
    if (!value || (opts.expires && opts.expires.getTime() < Date.now())) jar.delete(name);
    else jar.set(name, value, opts);
  }
}

/**
 * Runs a backend action for a server action: sends the form as JSON with the
 * visitor's session, relays any cookies, refreshes the page on success (or when
 * someone else changed the record meanwhile) and returns the API's ActionResult
 * for the form to show.
 */
export async function act<T = undefined>(method: "POST" | "PUT" | "PATCH" | "DELETE", path: string, input?: Input): Promise<ActionResult<T>> {
  const body = input instanceof FormData ? formToObject(input) : (input ?? {});
  // Files never travel in actions (photos upload separately); drop any empty file inputs.
  for (const [k, v] of Object.entries(body)) if (typeof v === "object" && v !== null && "arrayBuffer" in v) delete body[k];

  let res: Response;
  let text: string;
  try {
    res = await apiFetch(path, { method, body });
    text = await res.text();
  } catch (err) {
    return {
      ok: false,
      message: neverArrived(err)
        ? "We couldn't reach the AniMap server, so nothing was saved. Please try again."
        : "The AniMap server didn't answer in time. Your change may have been saved, so check before you send it again.",
    };
  }
  await relayCookies(res);

  let data: unknown = null;
  try {
    data = JSON.parse(text, reviveDates);
  } catch {
    // Not JSON, so not from the API: its host answered for it while it wakes up or restarts.
    return { ok: false, message: "The AniMap server is still starting, so nothing was saved. Please try again in a minute." };
  }
  if (data && typeof data === "object" && "ok" in data) {
    const result = data as ActionResult<T>;
    if (result.ok || result.code === "conflict") refresh();
    return result;
  }
  const error = (data as { error?: string } | null)?.error;
  if (res.status === 401) return { ok: false, message: "Your session has ended. Please sign in again." };
  if (res.status === 403) return { ok: false, message: error ?? "You don't have access to do that." };
  return { ok: false, message: error ?? "Something went wrong on our side and nothing was saved. Please try again." };
}
