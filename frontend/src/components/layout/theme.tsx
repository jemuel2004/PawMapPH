"use client";

import { Monitor, Moon, Sun } from "lucide-react";
import { useSyncExternalStore } from "react";
import { cn } from "@/utils";

export type ThemeChoice = "light" | "dark" | "system";

function readChoice(): ThemeChoice {
  const m = document.cookie.match(/(?:^|; )pawmap_theme=(light|dark|system)/);
  return (m?.[1] as ThemeChoice) ?? "system";
}

export function applyTheme(choice: ThemeChoice) {
  document.cookie = `pawmap_theme=${choice}; path=/; max-age=31536000; samesite=lax`;
  if (choice === "system") document.documentElement.removeAttribute("data-theme");
  else document.documentElement.setAttribute("data-theme", choice);
  window.dispatchEvent(new Event("pawmap-theme"));
}

/** Whether the page is currently dark (explicit choice or OS preference). */
export function isDarkNow() {
  const attr = document.documentElement.getAttribute("data-theme");
  if (attr) return attr === "dark";
  return window.matchMedia("(prefers-color-scheme: dark)").matches;
}

/** Notifies on theme toggles and OS dark-mode switches. */
function subscribeTheme(onChange: () => void) {
  const mq = window.matchMedia("(prefers-color-scheme: dark)");
  mq.addEventListener("change", onChange);
  window.addEventListener("pawmap-theme", onChange);
  return () => {
    mq.removeEventListener("change", onChange);
    window.removeEventListener("pawmap-theme", onChange);
  };
}

/** Re-renders when the effective theme changes (toggle or OS switch). */
export function useIsDark() {
  return useSyncExternalStore(subscribeTheme, isDarkNow, () => false);
}

/**
 * One-tap light/dark switch for the public header, available to visitors too.
 * The colors cross-fade where the browser supports view transitions.
 */
export function ThemeToggle({ className }: { className?: string }) {
  const dark = useIsDark();
  const toggle = () => {
    const next: ThemeChoice = isDarkNow() ? "light" : "dark";
    const reduce = window.matchMedia("(prefers-reduced-motion: reduce)").matches;
    if (!reduce && "startViewTransition" in document) document.startViewTransition(() => applyTheme(next));
    else applyTheme(next);
  };
  return (
    <button
      type="button"
      onClick={toggle}
      className={cn(
        "relative inline-flex size-10 items-center justify-center overflow-hidden rounded-lg text-muted-foreground transition-[background-color,color,scale] duration-150 hover:bg-surface-muted hover:text-foreground active:scale-95",
        className,
      )}
      aria-label={dark ? "Switch to light mode" : "Switch to dark mode"}
      title={dark ? "Light mode" : "Dark mode"}
    >
      <Sun className={cn("size-5 transition-[opacity,scale,rotate] duration-300 ease-out", dark ? "scale-100 opacity-100" : "scale-75 opacity-0")} aria-hidden />
      <Moon className={cn("absolute size-5 transition-[opacity,scale,rotate] duration-300 ease-out", dark ? "scale-75 opacity-0" : "scale-100 opacity-100")} aria-hidden />
    </button>
  );
}

const OPTIONS: { value: ThemeChoice; label: string; icon: typeof Sun }[] = [
  { value: "light", label: "Light", icon: Sun },
  { value: "dark", label: "Dark", icon: Moon },
  { value: "system", label: "System", icon: Monitor },
];

/** Three-way segmented control used in menus. */
export function ThemeSwitcher({ className }: { className?: string }) {
  const choice = useSyncExternalStore(subscribeTheme, readChoice, () => "system" as ThemeChoice);
  return (
    <div role="radiogroup" aria-label="Theme" className={cn("grid grid-cols-3 gap-1 rounded-md bg-surface-muted p-1", className)}>
      {OPTIONS.map((o) => (
        <button
          key={o.value}
          role="radio"
          aria-checked={choice === o.value}
          onClick={(e) => {
            e.stopPropagation();
            applyTheme(o.value);
          }}
          className={cn(
            "flex h-7 items-center justify-center gap-1.5 rounded text-xs transition-[background-color,color,box-shadow] duration-150",
            choice === o.value ? "bg-surface text-foreground shadow-xs" : "text-muted-foreground hover:text-foreground",
          )}
        >
          <o.icon className="size-3.5" aria-hidden />
          {o.label}
        </button>
      ))}
    </div>
  );
}
