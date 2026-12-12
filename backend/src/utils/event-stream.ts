import type { Response } from "express";

const PING_MS = 25_000;
type Send = (event: string, data: unknown) => void;

/**
 * Answers with Server-Sent Events. `listen` starts listening and returns how to stop, which
 * happens as soon as the tab closes. `stillAllowed` is asked now and then, so a tab left open
 * after signing out or a suspension stops receiving.
 */
export async function eventStream(res: Response, listen: (send: Send) => Promise<() => void>, stillAllowed?: () => Promise<boolean>) {
  res.writeHead(200, {
    "Content-Type": "text/event-stream; charset=utf-8",
    "Cache-Control": "no-cache, no-transform",
    Connection: "keep-alive",
    "X-Accel-Buffering": "no",
  });
  const send: Send = (event, data) => {
    if (!res.writableEnded) res.write(`event: ${event}\ndata: ${JSON.stringify(data)}\n\n`);
  };

  let closed = false;
  let stop: (() => void) | null = null;
  let pings = 0;
  const ping = setInterval(async () => {
    res.write(": ping\n\n");
    if (stillAllowed && ++pings % 4 === 0 && !(await stillAllowed().catch(() => true))) res.end();
  }, PING_MS);
  res.on("close", () => {
    closed = true;
    clearInterval(ping);
    stop?.();
  });

  stop = await listen(send);
  if (closed) stop();
}
