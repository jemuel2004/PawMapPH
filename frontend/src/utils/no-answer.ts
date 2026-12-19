/**
 * Marks "the API didn't answer" on a server error. In production a browser gets only an error's digest, never
 * its message, so this is how the error screen can tell a server that is waking up or restarting from a page
 * that is broken.
 */
export const NO_ANSWER = "api-no-answer";

/** What React says when the connection closes before the page is complete: in words in development, as a code in production. */
const CUT_OFF = /^(Connection closed\.|Minified React error #412;)/;

/**
 * Whether a page failed because an answer never came: the API didn't give one to the website (above), or the
 * connection to the browser was cut off.
 */
export const isNoAnswer = (error: { digest?: string; message?: string }) =>
  error.digest === NO_ANSWER || (!error.digest && CUT_OFF.test(error.message ?? ""));

/** Longer than waking up normally takes. From then on people are told that the server isn't answering. */
export const LONG_WAIT_MS = 180_000;

export const pause = (ms: number) => new Promise((resolve) => setTimeout(resolve, ms));

/**
 * Asks the API whether it's up until it says so (true). False means the wait ended first: it was stopped, or
 * it's no longer `needed`. Asking also wakes the API up, and starts it again if it failed to start.
 */
export async function waitForApi(stop: AbortSignal, needed = () => true): Promise<boolean> {
  const started = Date.now();
  while (!stop.aborted && needed()) {
    // While the API wakes up, its host holds the question until it can answer. A question that got lost is asked again.
    const ask = new AbortController();
    const cancel = () => ask.abort();
    const timer = setTimeout(cancel, 45_000);
    stop.addEventListener("abort", cancel);
    // Only the API itself says "ok". Its host may answer for it meanwhile, with a page of its own.
    const up = await fetch("/api/health", { cache: "no-store", signal: ask.signal })
      .then((res) => res.json())
      .then((health) => health.status === "ok", () => false);
    clearTimeout(timer);
    stop.removeEventListener("abort", cancel);
    if (up) return true;
    // Often at first, then every half minute.
    if (!stop.aborted) await pause(Date.now() - started < LONG_WAIT_MS ? 3000 : 30_000);
  }
  return false;
}
