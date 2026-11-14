/**
 * Forwards the browser's /api requests (map tiles, uploads, files, exports,
 * live notifications) to the backend, streaming both ways. Keeps the API on
 * the site's own origin, so the session cookie works and no CORS is needed.
 * A reverse proxy that routes /api straight to the backend makes this unused.
 */
const BACKEND_URL = (process.env.BACKEND_URL ?? "http://127.0.0.1:4000").replace(/\/$/, "");

// Hop-by-hop and host headers aren't forwarded.
const SKIP_REQUEST = new Set(["host", "connection", "keep-alive", "transfer-encoding", "upgrade", "content-length"]);
const SKIP_RESPONSE = new Set(["connection", "keep-alive", "transfer-encoding", "content-encoding", "content-length"]);

async function forward(request: Request, ctx: { params: Promise<{ path: string[] }> }) {
  const { path } = await ctx.params;
  const url = new URL(request.url);
  const target = `${BACKEND_URL}/api/${path.map(encodeURIComponent).join("/")}${url.search}`;

  const headers = new Headers();
  request.headers.forEach((value, key) => {
    if (!SKIP_REQUEST.has(key)) headers.set(key, value);
  });
  const client = request.headers.get("x-forwarded-for");
  headers.set("x-forwarded-host", url.host);
  headers.set("x-forwarded-proto", url.protocol.replace(":", ""));
  if (client) headers.set("x-forwarded-for", client);

  let upstream: Response;
  try {
    upstream = await fetch(target, {
      method: request.method,
      headers,
      body: request.method === "GET" || request.method === "HEAD" ? undefined : request.body,
      // Stream request bodies (uploads) without buffering them.
      duplex: "half",
      redirect: "manual",
      signal: request.signal,
    } as RequestInit);
  } catch {
    return Response.json({ error: "The PawMap server can't be reached right now. Please try again in a moment.", code: "unreachable" }, { status: 502 });
  }

  const out = new Headers();
  upstream.headers.forEach((value, key) => {
    if (!SKIP_RESPONSE.has(key) && key !== "set-cookie") out.set(key, value);
  });
  for (const cookie of upstream.headers.getSetCookie()) out.append("set-cookie", cookie);
  return new Response(upstream.body, { status: upstream.status, statusText: upstream.statusText, headers: out });
}

export { forward as GET, forward as POST, forward as PUT, forward as PATCH, forward as DELETE };
