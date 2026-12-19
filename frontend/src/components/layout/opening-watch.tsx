"use client";

import { useEffect } from "react";
import { pause, waitForApi } from "@/utils/no-answer";

/** Whether the opening screen is still up, as opposed to the error screen's own wait, which looks the same. */
const stillOpening = () => document.querySelector(".opening:not([data-waking])") !== null;

/**
 * Opens the page again when its connection was cut before anything arrived: a phone that lost its signal, or
 * was put away while the server woke up. Browsers don't report that, so the loading screen would stay for good.
 * The sign of it is a server that is up while the loading screen is still there.
 */
export function OpeningWatch() {
  useEffect(() => {
    if (!stillOpening()) return;
    const stop = new AbortController();
    void (async () => {
      if (!(await waitForApi(stop.signal, stillOpening))) return;
      // The page itself may be on its way. After a reload that didn't help, leave it more time, so a server in trouble isn't hurried.
      const navigation = performance.getEntriesByType("navigation")[0] as PerformanceNavigationTiming | undefined;
      await pause(navigation?.type === "reload" ? 60_000 : 8_000);
      if (!stop.signal.aborted && stillOpening()) window.location.reload();
    })();
    return () => stop.abort();
  }, []);
  return null;
}
