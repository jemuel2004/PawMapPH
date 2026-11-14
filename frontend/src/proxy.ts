import { NextResponse, type NextRequest } from "next/server";

const SESSION_COOKIE = "pawmap_session";

/** Areas that need a signed-in user. Role checks happen in the pages themselves. */
function needsSignIn(pathname: string) {
  return (
    /^\/(admin|rescuer|shelter|account|notifications|report|feedback)(\/|$)/.test(pathname) ||
    /^\/lost-found\/new(\/|$)/.test(pathname) ||
    /^\/adopt\/[^/]+\/apply(\/|$)/.test(pathname)
  );
}

export function proxy(request: NextRequest) {
  const { pathname, search } = request.nextUrl;

  if (needsSignIn(pathname) && !request.cookies.get(SESSION_COOKIE)) {
    const url = request.nextUrl.clone();
    url.pathname = "/login";
    url.search = `?next=${encodeURIComponent(pathname + search)}`;
    return NextResponse.redirect(url);
  }

  // Lets server components know the current path (for "return here after sign-in").
  const headers = new Headers(request.headers);
  headers.set("x-pathname", pathname + search);
  return NextResponse.next({ request: { headers } });
}

export const config = {
  // API routes authorize themselves. Keeping them out of the proxy also matters
  // for uploads: Next buffers (and caps at 10 MB) bodies of proxied requests.
  matcher: ["/((?!api/|_next/static|_next/image|vendor/|favicon.ico|icon.svg|.*\\.(?:png|jpg|jpeg|svg|webp|ico|txt|mjs)$).*)"],
};
