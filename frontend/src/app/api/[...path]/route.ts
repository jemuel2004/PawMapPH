import { ANSWER_TIMEOUT_MS } from "@/services/api-client";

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

  // How long the API may take to start answering. Streams and downloads then last as long as they need.
  // Uploads are left out: their answer only starts once the whole file has arrived.
  const late = new AbortController();
  const timer = request.body ? undefined : setTimeout(() => late.abort(), ANSWER_TIMEOUT_MS);
  let upstream: Response;
  try {
    upstream = await fetch(target, {
      method: request.method,
      headers,
      body: request.method === "GET" || request.method === "HEAD" ? undefined : request.body,
      // Stream request bodies (uploads) without buffering them.
      duplex: "half",
      // The visitor's cookie is already among the headers. With "include", fetch would turn a 401
      // to a streamed request into a connection error, as it can't send the stream a second time.
      credentials: "omit",
      redirect: "manual",
      signal: AbortSignal.any([request.signal, late.signal]),
    } as RequestInit);
  } catch {
    if (late.signal.aborted) {
      return Response.json({ error: "AniMap is taking too long to answer. Please try again in a moment.", code: "timeout" }, { status: 504 });
    }
    return Response.json({ error: "The AniMap server can't be reached right now. Please try again in a moment.", code: "unreachable" }, { status: 502 });
  } finally {
    clearTimeout(timer);
  }

  const out = new Headers();
  upstream.headers.forEach((value, key) => {
    if (!SKIP_RESPONSE.has(key) && key !== "set-cookie") out.set(key, value);
  });
  for (const cookie of upstream.headers.getSetCookie()) out.append("set-cookie", cookie);
  return new Response(upstream.body, { status: upstream.status, statusText: upstream.statusText, headers: out });
}

export { forward as GET, forward as POST, forward as PUT, forward as PATCH, forward as DELETE };
