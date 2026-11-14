const ORIGIN = "http://pawmap.invalid";

/**
 * Where to send someone after signing in (the `next` parameter): a path on this
 * site, or null. Browsers resolve "//host", "/\host", tabs or newlines inside
 * the slashes, and dot segments ("/a/..//host") to other sites, so the value is
 * parsed the way a browser parses it, and only a path that stays on this site
 * is returned. The sign-in and registration pages are refused too: sending a
 * signed-in visitor back to them would loop.
 */
export function safeNextPath(next: unknown): string | null {
  if (typeof next !== "string" || !next.startsWith("/")) return null;
  let url: URL;
  try {
    url = new URL(next, ORIGIN);
  } catch {
    return null;
  }
  const path = url.pathname + url.search + url.hash;
  if (url.origin !== ORIGIN || path.startsWith("//")) return null;
  return /^\/(login|register)(\/|$)/.test(url.pathname) ? null : path;
}
