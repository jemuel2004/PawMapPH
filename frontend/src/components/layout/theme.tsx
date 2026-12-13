"use client";

import { Monitor, Moon, Sun } from "lucide-react";
import { DropdownMenu as M } from "radix-ui";
import { useSyncExternalStore } from "react";
import { Segmented } from "@/components/ui/segmented";
import { cn } from "@/utils";
import { setPreferenceCookie } from "@/utils/cookie-consent";

export type ThemeChoice = "light" | "dark" | "system";

function readChoice(): ThemeChoice {
  const m = document.cookie.match(/(?:^|; )pawmap_theme=(light|dark|system)/);
  return (m?.[1] as ThemeChoice) ?? "system";
}

export function applyTheme(choice: ThemeChoice) {
  setPreferenceCookie("pawmap_theme", choice);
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
 * One-tap light/dark switch for visitors on wide screens; everyone else has the choice in a menu.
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

const useThemeChoice = () => useSyncExternalStore(subscribeTheme, readChoice, () => "system" as ThemeChoice);

/** Light, dark or the device's own setting. */
export function ThemeSwitcher() {
  return <Segmented label="Appearance" fill value={useThemeChoice()} options={OPTIONS.map((o) => ({ ...o, icon: <o.icon /> }))} onChange={applyTheme} />;
}

/** The same choice as items of a dropdown menu, where only menu items can be reached with the keyboard. */
export function ThemeMenuItems() {
  return (
    <M.RadioGroup value={useThemeChoice()} onValueChange={(v) => applyTheme(v as ThemeChoice)} aria-label="Appearance" className="mx-1 mb-1 grid grid-cols-3 gap-1 rounded-lg bg-surface-muted p-1">
      {OPTIONS.map((o) => (
        <M.RadioItem
          key={o.value}
          value={o.value}
          // The menu stays open, to see the change.
          onSelect={(e) => e.preventDefault()}
          className="flex h-8 cursor-pointer items-center justify-center gap-1.5 rounded-md text-xs text-muted-foreground outline-none transition-[background-color,color,box-shadow] duration-150 data-[state=checked]:bg-surface data-[highlighted]:text-foreground data-[state=checked]:text-foreground data-[state=checked]:shadow-xs data-[highlighted]:ring-2 data-[highlighted]:ring-border-strong"
        >
          <o.icon className="size-3.5" aria-hidden />
          {o.label}
        </M.RadioItem>
      ))}
    </M.RadioGroup>
  );
}
