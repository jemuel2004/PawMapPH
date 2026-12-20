import type { ReactNode } from "react";

/** The map fills the screen (globals.css, data-one-screen): edge to edge on phones, in a rounded frame on wide screens. */
export function MapFrame({ children }: { children: ReactNode }) {
  return (
    <div data-one-screen className="lg:px-6 lg:py-3">
      <div className="h-full lg:overflow-hidden lg:rounded-2xl lg:border lg:border-border lg:shadow-sm">{children}</div>
    </div>
  );
}
