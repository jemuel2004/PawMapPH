"use client";

import { useSyncExternalStore, type ReactNode } from "react";

const subscribe = (onChange: () => void) => {
  window.addEventListener("scroll", onChange, { passive: true });
  return () => window.removeEventListener("scroll", onChange);
};

/**
 * The public site's navigation bar: full width, edge to edge, and sticky at the
 * top. Its height is --site-header (globals.css; the map pages are sized to it)
 * plus the phone's safe area. Once the page scrolls, the bar casts a shadow on
 * the content passing underneath.
 */
export function HeaderFrame({ children }: { children: ReactNode }) {
  const scrolled = useSyncExternalStore(subscribe, () => window.scrollY > 8, () => false);
  return (
    <header
      data-scrolled={scrolled}
      className={
        "on-nav no-print sticky top-0 z-40 pt-[env(safe-area-inset-top)] backdrop-blur-xl " +
        "bg-[linear-gradient(100deg,color-mix(in_srgb,var(--nav-deep)_96%,transparent),color-mix(in_srgb,var(--nav)_92%,transparent)_60%)] " +
        "shadow-[inset_0_-1px_0_rgb(255_255_255/0.07)] transition-shadow duration-300 " +
        "data-[scrolled=true]:shadow-[inset_0_-1px_0_rgb(255_255_255/0.07),0_14px_30px_-16px_rgb(9_33_26/0.65)]"
      }
    >
      <div className="flex h-[var(--site-header)] items-center gap-1.5 px-3 sm:px-5 lg:gap-3 lg:px-8">{children}</div>
    </header>
  );
}
