import type { CSSProperties, ReactNode } from "react";
import { cn } from "@/utils";

const riseDelay = (ms: number) => ({ "--rise-delay": `${ms}ms` }) as CSSProperties;

/**
 * A page-sized message for "not found", "no access" and "something broke":
 * a floating icon tile, what happened in plain words, and the ways forward.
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
  /** Shown large and faint behind the message, e.g. "404". */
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
    <Tag className={cn("relative isolate flex flex-col items-center justify-center overflow-hidden px-4 text-center", compact ? "min-h-[65vh] py-12" : "min-h-dvh py-16")}>
      {!compact && (
        <>
          <div aria-hidden className="hero-glow absolute inset-0 -z-10" />
          <div aria-hidden className="dot-grid absolute inset-0 -z-10 opacity-60" />
        </>
      )}
      {code && (
        <p aria-hidden className="font-display pointer-events-none absolute left-1/2 top-1/2 -z-10 -translate-x-1/2 -translate-y-[64%] select-none text-[10rem] font-bold leading-none text-foreground/[0.045] sm:text-[16rem]">
          {code}
        </p>
      )}
      <div className="animate-pop">
        <div className="relative animate-float">
          <span className="flex size-20 items-center justify-center rounded-3xl bg-surface text-primary shadow-lg ring-1 ring-border [&_svg]:size-9 [&_svg]:stroke-[1.75]">{icon}</span>
          {/* The tile's shadow on the "ground". */}
          <span aria-hidden className="absolute -bottom-5 left-1/2 h-2 w-12 -translate-x-1/2 rounded-full bg-foreground/10 blur-[3px]" />
        </div>
      </div>
      <h1 className="rise mt-10 max-w-xl text-3xl font-bold sm:text-4xl" style={riseDelay(80)}>{title}</h1>
      <p className="rise mt-3 max-w-md text-base text-muted-foreground" style={riseDelay(140)}>{text}</p>
      {detail && <div className="rise mt-3" style={riseDelay(180)}>{detail}</div>}
      {children && <div className="rise mt-8 flex flex-wrap justify-center gap-3" style={riseDelay(220)}>{children}</div>}
    </Tag>
  );
}
