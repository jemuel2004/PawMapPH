"use client";

import { CircleAlert, CircleCheck, Info, LoaderCircle, TriangleAlert } from "lucide-react";
import { Toaster as Sonner } from "sonner";

/** Notices sit at the left: forms, tables and pagers have their buttons at the right. */
export function Toaster() {
  return (
    <Sonner
      position="bottom-left"
      visibleToasts={4}
      closeButton
      gap={8}
      style={{ fontFamily: "inherit" }}
      offset={{ bottom: "calc(16px + env(safe-area-inset-bottom))", left: "calc(16px + env(safe-area-inset-left))" }}
      // --mobile-bottom-ui: what is fixed to the bottom of a phone's screen (globals.css).
      mobileOffset={{ bottom: "calc(12px + var(--mobile-bottom-ui, 0px) + env(safe-area-inset-bottom))", left: "12px", right: "12px" }}
      icons={{
        success: <CircleCheck className="size-[18px] text-success" />,
        error: <CircleAlert className="size-[18px] text-danger" />,
        warning: <TriangleAlert className="size-[18px] text-warning" />,
        info: <Info className="size-[18px] text-info" />,
        loading: <LoaderCircle className="size-[18px] animate-spin text-muted-foreground" />,
      }}
      toastOptions={{
        unstyled: true,
        classNames: {
          toast:
            "group pointer-events-auto relative flex w-full items-start gap-3 overflow-hidden rounded-xl border border-border bg-surface p-4 pr-10 text-foreground shadow-lg sm:w-[380px] " +
            "before:absolute before:inset-y-0 before:left-0 before:w-1 before:bg-border-strong",
          title: "text-sm font-semibold leading-snug",
          success: "before:!bg-success",
          error: "before:!bg-danger",
          warning: "before:!bg-warning",
          info: "before:!bg-info",
          description: "mt-0.5 text-sm leading-snug text-muted-foreground",
          icon: "mt-px shrink-0",
          closeButton:
            "!absolute !right-2 !top-2 !left-auto !size-6 !transform-none rounded-md !border-0 !bg-transparent text-subtle-foreground hover:!bg-surface-muted hover:text-foreground",
          actionButton:
            "ml-auto shrink-0 self-center rounded-md bg-primary px-3 py-1.5 text-xs font-semibold text-primary-foreground transition-colors hover:bg-primary-hover",
          cancelButton: "rounded-md px-2 py-1 text-xs text-muted-foreground hover:bg-surface-muted",
        },
      }}
    />
  );
}
