"use client";

import { Dialog as D } from "radix-ui";
import { X } from "lucide-react";
import type { ReactNode } from "react";
import { cn } from "@/utils";

export const Dialog = D.Root;
export const DialogTrigger = D.Trigger;
export const DialogClose = D.Close;

export function DialogContent({
  title,
  description,
  icon,
  tone = "primary",
  children,
  footer,
  size = "md",
  className,
  onOpenAutoFocus,
}: {
  title: ReactNode;
  description?: ReactNode;
  /** Shown in a tinted circle beside the title (confirmations). */
  icon?: ReactNode;
  tone?: "primary" | "danger";
  children?: ReactNode;
  footer?: ReactNode;
  size?: "sm" | "md" | "lg" | "xl";
  className?: string;
  onOpenAutoFocus?: (e: Event) => void;
}) {
  const width = { sm: "sm:max-w-md", md: "sm:max-w-lg", lg: "sm:max-w-2xl", xl: "sm:max-w-4xl" }[size];
  return (
    <D.Portal>
      <D.Overlay className="fixed inset-0 z-50 bg-black/45 backdrop-blur-[2px] data-[state=closed]:animate-fade-out data-[state=open]:animate-fade-in" />
      <D.Content
        onOpenAutoFocus={onOpenAutoFocus}
        className={cn(
          "fixed inset-x-0 bottom-0 z-50 flex max-h-[92dvh] flex-col rounded-t-2xl border border-border bg-surface shadow-lg outline-none",
          "data-[state=open]:animate-sheet-up data-[state=closed]:animate-sheet-down",
          "sm:inset-auto sm:left-1/2 sm:top-1/2 sm:w-full sm:-translate-x-1/2 sm:-translate-y-1/2 sm:rounded-2xl sm:data-[state=open]:animate-scale-in sm:data-[state=closed]:animate-scale-out",
          "pb-[env(safe-area-inset-bottom)] sm:pb-0",
          width,
          className,
        )}
      >
        <div className="flex items-start gap-3.5 border-b border-border px-5 py-4">
          {icon && (
            <span
              className={cn(
                "flex size-10 shrink-0 animate-pop items-center justify-center rounded-full [&_svg]:size-5",
                tone === "danger" ? "bg-danger-soft text-danger-foreground" : "bg-primary-soft text-primary",
              )}
              aria-hidden
            >
              {icon}
            </span>
          )}
          <div className="min-w-0 flex-1">
            <D.Title className="font-display text-lg font-semibold text-foreground">{title}</D.Title>
            {description ? (
              <D.Description className="mt-1 text-sm text-muted-foreground">{description}</D.Description>
            ) : (
              <D.Description className="sr-only">{typeof title === "string" ? title : "Dialog"}</D.Description>
            )}
          </div>
          <D.Close className="-mr-1.5 -mt-1 rounded-lg p-2 text-subtle-foreground transition-colors duration-150 hover:bg-surface-muted hover:text-foreground" aria-label="Close">
            <X className="size-[18px]" />
          </D.Close>
        </div>
        {children && <div className="min-h-0 flex-1 overflow-y-auto px-5 py-4">{children}</div>}
        {footer && <div className="flex flex-col-reverse gap-2 border-t border-border px-5 py-3.5 sm:flex-row sm:justify-end">{footer}</div>}
      </D.Content>
    </D.Portal>
  );
}

/** Slide-over panel from the side (used for mobile navigation and filters). */
export function SheetContent({
  side = "left",
  title,
  children,
  className,
}: {
  side?: "left" | "right";
  title: string;
  children: ReactNode;
  className?: string;
}) {
  return (
    <D.Portal>
      <D.Overlay className="fixed inset-0 z-50 bg-black/45 backdrop-blur-[2px] data-[state=closed]:animate-fade-out data-[state=open]:animate-fade-in" />
      <D.Content
        className={cn(
          "fixed inset-y-0 z-50 flex w-[85vw] max-w-xs flex-col bg-surface shadow-lg outline-none",
          side === "left"
            ? "left-0 border-r border-border data-[state=open]:animate-slide-in-left data-[state=closed]:animate-slide-out-left"
            : "right-0 border-l border-border data-[state=open]:animate-slide-in-right data-[state=closed]:animate-slide-out-right",
          "pt-[env(safe-area-inset-top)] pb-[env(safe-area-inset-bottom)]",
          className,
        )}
      >
        <D.Title className="sr-only">{title}</D.Title>
        <D.Description className="sr-only">{title}</D.Description>
        {children}
      </D.Content>
    </D.Portal>
  );
}
