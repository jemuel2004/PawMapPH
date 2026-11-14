"use client";

import { usePathname, useSearchParams } from "next/navigation";
import { useEffect, useState } from "react";

/**
 * A thin bar across the top of the window while the next page loads. It starts
 * when a link to another page is clicked and finishes when the address
 * changes, so a slow page never feels like a dead click. Styles: globals.css.
 */
export function NavProgress() {
  const url = `${usePathname()}?${useSearchParams()}`;
  const [state, setState] = useState<"idle" | "loading" | "done">("idle");
  // Counts loads, so each one gets a fresh bar that starts from the left edge.
  const [run, setRun] = useState(0);
  const [seenUrl, setSeenUrl] = useState(url);

  // The address changed: the page we were waiting for has arrived.
  if (seenUrl !== url) {
    setSeenUrl(url);
    if (state === "loading") setState("done");
  }

  useEffect(() => {
    const onClick = (e: MouseEvent) => {
      if (e.defaultPrevented || e.button !== 0 || e.metaKey || e.ctrlKey || e.shiftKey || e.altKey) return;
      const link = (e.target as Element | null)?.closest?.("a[href]") as HTMLAnchorElement | null;
      if (!link || link.target === "_blank" || link.hasAttribute("download")) return;
      const to = new URL(link.href, window.location.href);
      if (to.origin !== window.location.origin || to.pathname.startsWith("/api/")) return;
      // Same page (or only its #anchor): nothing will load.
      if (to.pathname === window.location.pathname && to.search === window.location.search) return;
      setRun((n) => n + 1);
      setState("loading");
    };
    // Capture phase: Next's <Link> cancels the browser's own navigation (preventDefault) in its
    // click handler, which runs before a bubbling listener here would, so the bar never started.
    document.addEventListener("click", onClick, true);
    return () => document.removeEventListener("click", onClick, true);
  }, []);

  useEffect(() => {
    if (state === "idle") return;
    // "done" fades out; a load that never finishes (cancelled, opened elsewhere) is given up on.
    const t = setTimeout(() => setState(state === "done" ? "idle" : "done"), state === "done" ? 500 : 15_000);
    return () => clearTimeout(t);
  }, [state]);

  return (
    <div className="nav-progress no-print" data-state={state} aria-hidden>
      {state !== "idle" && <span key={run} />}
    </div>
  );
}
