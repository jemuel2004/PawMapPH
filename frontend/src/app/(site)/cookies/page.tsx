import type { Metadata } from "next";
import { Lock, ShieldCheck, SlidersHorizontal, type LucideIcon } from "lucide-react";
import { CookieSettings } from "@/components/layout/cookie-banner";
import { PageIntro } from "@/components/shared/page-intro";
import { IconTile, type TileTone } from "@/components/ui/icon-tile";

export const metadata: Metadata = {
  title: "Cookies",
  description: "The cookies AniMap PH uses, how long they last, and your choice.",
};

/** Every cookie and browser-storage entry the site sets (see utils/cookie-consent.ts). */
const GROUPS: { title: string; note: string; icon: LucideIcon; tone: TileTone; items: { name: string; purpose: string; lasts: string }[] }[] = [
  {
    title: "Necessary",
    note: "Always on. Signing in doesn't work without them.",
    icon: Lock,
    tone: "green",
    items: [
      { name: "pawmap_session", purpose: "Keeps you signed in", lasts: "30 days, or until you sign out" },
      { name: "pawmap_challenge", purpose: "Holds your place while you enter a sign-in code", lasts: "30 minutes" },
      { name: "pawmap_cookies", purpose: "Remembers your cookie choice", lasts: "1 year" },
    ],
  },
  {
    title: "Preferences",
    note: "Kept across visits only if you accept them. Otherwise they reset when you close the browser.",
    icon: SlidersHorizontal,
    tone: "blue",
    items: [
      { name: "pawmap_theme", purpose: "Light or dark mode", lasts: "1 year" },
      { name: "pawmap.map-view", purpose: "The map type you picked last (browser storage)", lasts: "Until you clear it" },
      { name: "pawmap-dismissed-…", purpose: "Announcements you closed while signed out (browser storage)", lasts: "Until you clear it" },
    ],
  },
];

export default function CookiesPage() {
  return (
    <div className="mx-auto max-w-4xl px-4 py-8 sm:px-6">
      <PageIntro title="Cookies" description="What AniMap keeps in your browser, and why." />

      <div className="space-y-5">
        <section className="rounded-2xl border border-border bg-surface p-5 shadow-xs sm:p-6" aria-labelledby="choice-title">
          <h2 id="choice-title" className="text-base font-semibold text-foreground">Your choice</h2>
          <p className="mb-4 mt-1 text-sm text-muted-foreground">Change it any time. Necessary cookies stay on either way.</p>
          <CookieSettings />
        </section>

        {GROUPS.map((group) => (
          <section key={group.title} className="overflow-hidden rounded-2xl border border-border bg-surface shadow-xs" aria-labelledby={`${group.title}-title`}>
            <div className="flex items-center gap-3.5 border-b border-border px-5 py-4 sm:px-6">
              <IconTile icon={group.icon} tone={group.tone} />
              <div className="min-w-0">
                <h2 id={`${group.title}-title`} className="text-base font-semibold text-foreground">{group.title}</h2>
                <p className="text-sm text-muted-foreground">{group.note}</p>
              </div>
            </div>
            <ul className="divide-y divide-border">
              {group.items.map((item) => (
                <li key={item.name} className="grid gap-x-6 gap-y-0.5 px-5 py-3 text-sm sm:grid-cols-[11rem_1fr_auto] sm:items-center sm:px-6">
                  <span className="font-mono text-[0.8125rem] font-medium text-foreground">{item.name}</span>
                  <span className="text-muted-foreground">{item.purpose}</span>
                  <span className="text-xs text-subtle-foreground sm:text-right">{item.lasts}</span>
                </li>
              ))}
            </ul>
          </section>
        ))}

        <section className="flex items-center gap-3.5 rounded-2xl border border-border bg-surface px-5 py-4 shadow-xs sm:px-6">
          <IconTile icon={ShieldCheck} tone="violet" />
          <p className="text-sm text-muted-foreground">
            <span className="font-semibold text-foreground">No ads or tracking.</span> AniMap uses no advertising or analytics cookies, and nothing that follows you to other sites.
          </p>
        </section>
      </div>
    </div>
  );
}
