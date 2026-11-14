import type { ReactNode } from "react";
import { cn } from "@/utils";

export const toneClasses = {
  neutral: "bg-surface-muted text-muted-foreground border-border",
  primary: "bg-primary-soft text-primary-soft-foreground border-transparent",
  success: "bg-success-soft text-success-foreground border-transparent",
  warning: "bg-warning-soft text-warning-foreground border-transparent",
  serious: "bg-serious-soft text-serious-foreground border-transparent",
  danger: "bg-danger-soft text-danger-foreground border-transparent",
  info: "bg-info-soft text-info-foreground border-transparent",
  outline: "bg-transparent text-muted-foreground border-border-strong",
} as const;

export type Tone = keyof typeof toneClasses;

const dotClasses: Record<Tone, string> = {
  neutral: "bg-subtle-foreground",
  primary: "bg-primary",
  success: "bg-success",
  warning: "bg-warning",
  serious: "bg-serious",
  danger: "bg-danger",
  info: "bg-info",
  outline: "bg-subtle-foreground",
};

export function Badge({ tone = "neutral", dot, icon, children, className }: {
  tone?: Tone;
  dot?: boolean;
  icon?: ReactNode;
  children: ReactNode;
  className?: string;
}) {
  return (
    <span
      className={cn(
        "inline-flex h-6 max-w-full items-center gap-1.5 whitespace-nowrap rounded-full border px-2 text-xs font-medium [&_svg]:size-3.5",
        toneClasses[tone],
        className,
      )}
    >
      {dot && <span className={cn("size-1.5 shrink-0 rounded-full", dotClasses[tone])} aria-hidden />}
      {icon}
      <span className="truncate">{children}</span>
    </span>
  );
}
