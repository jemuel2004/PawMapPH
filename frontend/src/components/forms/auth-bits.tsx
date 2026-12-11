"use client";

import { Eye, EyeOff, TimerReset } from "lucide-react";
import { useState, type ComponentProps } from "react";
import { Input } from "@/components/ui/form-controls";
import { formatClock } from "@/hooks/use-countdown";
import { cn } from "@/utils";

/** A password field with a show/hide button. */
export function PasswordInput({ className, ...props }: Omit<ComponentProps<typeof Input>, "type">) {
  const [show, setShow] = useState(false);
  const Icon = show ? EyeOff : Eye;
  return (
    <div className="relative">
      <Input {...props} type={show ? "text" : "password"} className={cn("pr-11", className)} />
      <button
        type="button"
        onClick={() => setShow((s) => !s)}
        className="absolute right-1 top-1/2 -translate-y-1/2 rounded-md p-2 text-subtle-foreground transition-colors duration-150 hover:bg-surface-muted hover:text-foreground"
        aria-label={show ? "Hide password" : "Show password"}
        aria-pressed={show}
      >
        {/* Remounted on toggle so the icon swaps with a small pop. */}
        <Icon key={show ? "hide" : "show"} className="size-[18px] animate-scale-in" />
      </button>
    </div>
  );
}

const LEVELS = [
  { label: "Too short", bar: "bg-danger", text: "text-danger-foreground" },
  { label: "Weak", bar: "bg-serious", text: "text-serious-foreground" },
  { label: "Okay", bar: "bg-warning", text: "text-warning-foreground" },
  { label: "Good", bar: "bg-success", text: "text-success-foreground" },
  { label: "Strong", bar: "bg-success", text: "text-success-foreground" },
] as const;

/** 0 (too short) to 4 (strong): length first, then variety. */
function score(password: string) {
  if (password.length < 8) return 0;
  const kinds = [/[a-z]/, /[A-Z]/, /\d/, /[^A-Za-z0-9]/].filter((r) => r.test(password)).length;
  return Math.min(4, 1 + (kinds >= 2 ? 1 : 0) + (kinds >= 3 ? 1 : 0) + (password.length >= 12 ? 1 : 0));
}

/** Four bars that fill as a new password gets stronger. Shown once typing starts. */
export function PasswordStrength({ password }: { password: string }) {
  if (!password) return null;
  const level = score(password);
  const { label, bar, text } = LEVELS[level];
  return (
    <div className="flex animate-fade-in items-center gap-3" aria-live="polite">
      <div className="flex flex-1 gap-1.5" aria-hidden>
        {[1, 2, 3, 4].map((i) => (
          <span key={i} className="h-1.5 flex-1 overflow-hidden rounded-full bg-surface-sunken">
            <span className={cn("block h-full origin-left rounded-full transition-[scale,background-color] duration-300 ease-out", bar, i <= Math.max(level, 1) ? "scale-x-100" : "scale-x-0")} />
          </span>
        ))}
      </div>
      <span className={cn("w-16 text-right text-xs font-medium", text)}>{label}</span>
    </div>
  );
}

/** Signing in is paused after too many wrong tries. The server keeps the real clock; this one only shows it. */
export function CooldownNotice({ seconds, className }: { seconds: number; className?: string }) {
  return (
    <div role="alert" className={cn("flex animate-fade-up items-start gap-3 rounded-xl bg-warning-soft px-4 py-3 text-sm text-warning-foreground", className)}>
      <TimerReset className="mt-0.5 size-[18px] shrink-0" aria-hidden />
      <div>
        <p className="font-medium">Signing in is paused after too many wrong tries.</p>
        <p className="mt-0.5">
          You can try again in <span role="timer" className="font-semibold tabular-nums">{formatClock(seconds)}</span>.
        </p>
      </div>
    </div>
  );
}

/**
 * Covers the sign-in card once the server accepts the credentials: a check
 * mark draws itself while the next page loads. It never delays the redirect.
 */
export function AuthSuccess({ title, text }: { title: string; text: string }) {
  return (
    <div className="absolute inset-0 z-10 flex animate-fade-in flex-col items-center justify-center gap-3 bg-surface px-6 text-center" role="status">
      <svg viewBox="0 0 52 52" className="size-16 animate-pop text-success" aria-hidden>
        <circle cx="26" cy="26" r="23" fill="currentColor" opacity="0.12" />
        <circle cx="26" cy="26" r="23" fill="none" stroke="currentColor" strokeWidth="2.5" pathLength="1" strokeDasharray="1" strokeDashoffset="1" className="animate-draw" />
        <path
          d="M15.5 27l7.5 7.5L37 19"
          fill="none"
          stroke="currentColor"
          strokeWidth="4"
          strokeLinecap="round"
          strokeLinejoin="round"
          pathLength="1"
          strokeDasharray="1"
          strokeDashoffset="1"
          className="animate-draw [animation-delay:250ms] [animation-duration:450ms]"
        />
      </svg>
      <p className="font-display text-xl font-semibold">{title}</p>
      <p className="text-sm text-muted-foreground">{text}</p>
    </div>
  );
}
