import type { ReactNode } from "react";
import { cn } from "@/utils";

/** The title block at the top of a public page: what the page is, in a line, and its main actions. */
export function PageIntro({ title, description, actions, className }: { title: ReactNode; description?: ReactNode; actions?: ReactNode; className?: string }) {
  return (
    <div className={cn("mb-8 flex flex-col gap-4 sm:flex-row sm:items-end sm:justify-between", className)}>
      <div className="min-w-0">
        <h1 className="text-3xl font-bold sm:text-4xl">{title}</h1>
        {description && <p className="mt-2 max-w-2xl text-pretty text-base text-muted-foreground sm:text-lg">{description}</p>}
      </div>
      {actions && <div className="flex shrink-0 flex-wrap gap-2">{actions}</div>}
    </div>
  );
}

/** The card a public form stands on. */
export function FormCard({ children }: { children: ReactNode }) {
  return <div className="rounded-2xl border border-border bg-surface p-5 shadow-xs sm:p-8">{children}</div>;
}

/** Frame around an empty state on a public list page. */
export function EmptyFrame({ children }: { children: ReactNode }) {
  return <div className="rounded-2xl border border-dashed border-border-strong bg-surface/70">{children}</div>;
}
