"use client";

import Link from "next/link";
import { Check, Cookie } from "lucide-react";
import { useSyncExternalStore } from "react";
import { Button } from "@/components/ui/button";
import { IconTile } from "@/components/ui/icon-tile";
import { readCookieChoice, saveCookieChoice, subscribeCookieChoice, type CookieChoice } from "@/utils/cookie-consent";
import { toast } from "@/utils/toast";

const useCookieChoice = () => useSyncExternalStore(subscribeCookieChoice, readCookieChoice, () => null);

/**
 * Asks once which cookies to use, in a card at the bottom of the screen. The root layout renders it
 * only while the visitor hasn't chosen; the choice can be changed later on /cookies.
 */
export function CookieBanner() {
  const choice = useCookieChoice();
  if (choice) return null;
  return (
    <section
      aria-labelledby="cookie-banner-title"
      className="no-print fixed inset-x-3 bottom-[calc(12px+var(--mobile-bottom-ui,0px)+env(safe-area-inset-bottom))] z-40 animate-fade-up sm:inset-x-auto sm:bottom-5 sm:right-5 sm:w-[26rem]"
    >
      <div className="rounded-2xl border border-border bg-surface p-4 shadow-lg sm:p-5">
        <div className="flex items-start gap-3.5">
          <IconTile icon={Cookie} tone="amber" />
          <div className="min-w-0">
            <h2 id="cookie-banner-title" className="font-semibold text-foreground">Cookies on AniMap</h2>
            <p className="mt-1 text-sm leading-relaxed text-muted-foreground">
              We use cookies to keep you signed in. With your OK, we also remember your theme and map style. No ads or tracking.{" "}
              <Link href="/cookies" className="font-medium text-primary underline underline-offset-2">Cookie policy</Link>
            </p>
          </div>
        </div>
        <div className="mt-4 grid grid-cols-2 gap-2">
          <Button variant="secondary" size="sm" className="w-full" onClick={() => saveCookieChoice("necessary")}>Necessary only</Button>
          <Button size="sm" className="w-full" onClick={() => saveCookieChoice("all")}>Accept all</Button>
        </div>
      </div>
    </section>
  );
}

const OPTIONS: { value: CookieChoice; label: string; detail: string }[] = [
  { value: "necessary", label: "Necessary only", detail: "Preferences reset when you close the browser." },
  { value: "all", label: "Accept all", detail: "Preferences are remembered for a year." },
];

/** The same choice on the cookie policy page, showing the current one. */
export function CookieSettings() {
  const choice = useCookieChoice();
  const choose = (value: CookieChoice) => {
    saveCookieChoice(value);
    toast.success("Cookie choice saved.");
  };
  return (
    <div className="grid gap-3 sm:grid-cols-2" role="group" aria-label="Cookie choice">
      {OPTIONS.map((o) => {
        const on = choice === o.value;
        return (
          <button
            key={o.value}
            type="button"
            aria-pressed={on}
            onClick={() => choose(o.value)}
            className={
              "flex items-start gap-3 rounded-xl border p-4 text-left transition-colors duration-150 " +
              (on ? "border-primary bg-primary-soft" : "border-border bg-surface hover:border-border-strong hover:bg-surface-muted")
            }
          >
            <span
              className={"mt-0.5 flex size-5 shrink-0 items-center justify-center rounded-full border " + (on ? "border-primary bg-primary text-primary-foreground" : "border-border-strong")}
              aria-hidden
            >
              {on && <Check className="size-3.5" strokeWidth={3} />}
            </span>
            <span className="min-w-0">
              <span className="block text-sm font-semibold text-foreground">{o.label}</span>
              <span className="mt-0.5 block text-sm text-muted-foreground">{o.detail}</span>
            </span>
          </button>
        );
      })}
    </div>
  );
}
