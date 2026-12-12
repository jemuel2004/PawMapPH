import type { ReactNode } from "react";

/** The buttons of a long form, kept in view at the bottom of the screen. Toasts sit above it (globals.css). */
export function FormBar({ children }: { children: ReactNode }) {
  return (
    <div
      data-form-bar
      className="sticky bottom-0 z-10 -mx-4 flex justify-end gap-2 border-t border-border bg-background/95 px-4 py-3 backdrop-blur sm:mx-0 sm:rounded-lg sm:border"
    >
      {children}
    </div>
  );
}
