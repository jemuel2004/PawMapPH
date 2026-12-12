import type { ReactNode } from "react";
import { cn } from "@/utils";

/**
 * A page-sized message for "not found", "no access" and "something broke":
 * what happened in plain words, and the ways forward.
 * `compact` fits inside a page frame (header and footer stay on screen).
 */
export function StatusScreen({
  code,
  icon,
  title,
  text,
  detail,
  compact,
  children,
}: {
  /** Shown small under the message, for people who report the problem. */
  code?: string;
  icon: ReactNode;
  title: string;
  text: ReactNode;
  detail?: ReactNode;
  compact?: boolean;
  children?: ReactNode;
}) {
  const Tag = compact ? "div" : "main";
  return (
    <Tag className={cn("flex flex-col items-center justify-center px-4 text-center", compact ? "min-h-[65vh] py-12" : "min-h-dvh py-16")}>
      <span className="text-primary [&_svg]:size-12 [&_svg]:stroke-[1.5]" aria-hidden>{icon}</span>
      <h1 className="mt-6 max-w-xl text-3xl font-bold sm:text-4xl">{title}</h1>
      <p className="mt-3 max-w-md text-base text-muted-foreground">{text}</p>
      {detail && <div className="mt-3">{detail}</div>}
      {children && <div className="mt-8 flex flex-wrap justify-center gap-3">{children}</div>}
      {code && <p className="tabular mt-8 text-xs text-subtle-foreground">Error {code}</p>}
    </Tag>
  );
}
