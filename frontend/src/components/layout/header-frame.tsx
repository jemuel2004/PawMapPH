"use client";

import { useSyncExternalStore, type ReactNode } from "react";
import { cn } from "@/utils";

const subscribe = (onChange: () => void) => {
  window.addEventListener("scroll", onChange, { passive: true });
  return () => window.removeEventListener("scroll", onChange);
};

/**
 * The navigation bar of the public site and the dashboards: full width, edge to edge, and
 * sticky at the top. Its height is --site-header (globals.css) plus the phone's safe area.
 * Once the page scrolls, the bar casts a shadow on the content passing underneath. Before it
 * comes a link past the menu, seen only by those who use the keyboard.
 */
export function HeaderFrame({ children, className }: { children: ReactNode; className?: string }) {
  const scrolled = useSyncExternalStore(subscribe, () => window.scrollY > 8, () => false);
  return (
    <>
      <a href="#main" className="sr-only z-50 rounded-md bg-surface px-3 py-2 focus:not-sr-only focus:fixed focus:left-3 focus:top-3">
        Skip to content
      </a>
      <header
        data-scrolled={scrolled}
        className={
          "on-nav no-print sticky top-0 z-40 pt-[env(safe-area-inset-top)] backdrop-blur-xl " +
          "bg-[linear-gradient(100deg,color-mix(in_srgb,var(--nav-deep)_96%,transparent),color-mix(in_srgb,var(--nav)_92%,transparent)_60%)] " +
          "shadow-[inset_0_-1px_0_rgb(255_255_255/0.07)] transition-shadow duration-300 " +
          "data-[scrolled=true]:shadow-[inset_0_-1px_0_rgb(255_255_255/0.07),0_14px_30px_-16px_rgb(9_33_26/0.65)]"
        }
      >
        <div className={cn("flex h-[var(--site-header)] items-center gap-1 px-2 min-[22rem]:gap-1.5 min-[22rem]:px-3 sm:px-5 lg:gap-3 lg:px-8", className)}>{children}</div>
      </header>
    </>
  );
}
