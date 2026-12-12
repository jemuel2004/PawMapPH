"use client";

import { useEffect, useRef } from "react";

const AWAY_MS = 60_000;

type Options = {
  /** Connected again after a break: load what changed meanwhile. */
  onReturn?: () => void;
  /** The connection was lost; the browser is trying again by itself. */
  onDrop?: () => void;
};

/**
 * Listens to one of the API's live streams (Server-Sent Events). Browsers allow only a few
 * connections to a site at a time, shared by all its tabs, so a tab that stays in the background
 * gives its connection up after a minute and takes it again when it is looked at.
 */
export function useLiveStream(url: string, on: Record<string, (data: string) => void>, { onReturn, onDrop }: Options = {}) {
  const latest = useRef({ on, onReturn, onDrop });
  useEffect(() => {
    latest.current = { on, onReturn, onDrop };
  });

  useEffect(() => {
    let stream: EventSource | null = null;
    let away: ReturnType<typeof setTimeout> | undefined;
    let missed = document.hidden;
    const open = () => {
      stream = new EventSource(url);
      for (const name of Object.keys(latest.current.on)) {
        stream.addEventListener(name, (e) => latest.current.on[name]?.((e as MessageEvent<string>).data));
      }
      stream.onopen = () => {
        if (missed) latest.current.onReturn?.();
        missed = false;
      };
      stream.onerror = () => {
        missed = true;
        latest.current.onDrop?.();
      };
    };
    const close = () => {
      stream?.close();
      stream = null;
      missed = true;
    };
    const onVisibility = () => {
      clearTimeout(away);
      if (document.hidden) away = setTimeout(close, AWAY_MS);
      // Closed here, or by the browser after an answer it couldn't use (such as an error page).
      else if (!stream || stream.readyState === EventSource.CLOSED) {
        close();
        open();
      }
    };
    if (!document.hidden) open();
    document.addEventListener("visibilitychange", onVisibility);
    return () => {
      document.removeEventListener("visibilitychange", onVisibility);
      clearTimeout(away);
      close();
    };
  }, [url]);
}
