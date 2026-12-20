import Link from "next/link";
import type { ReactNode } from "react";
import { ArrowLeft, HeartHandshake, Search, Siren, Stethoscope } from "lucide-react";
import { ThemeToggle } from "@/components/layout/theme";
import { PawScene } from "@/components/scene/paw-scene";
import { Logo } from "@/components/shared/brand";
import { getPublicSettings } from "@/services/settings";

// What AniMap PH is for, in the colors of the map's markers (and of the pins on the island).
const POINTS = [
  { icon: Siren, text: "Report a rescue", color: "var(--series-2)" },
  { icon: Search, text: "Find lost pets", color: "var(--series-5)" },
  { icon: HeartHandshake, text: "Adopt", color: "var(--series-3)" },
  { icon: Stethoscope, text: "Vets and shelters", color: "var(--series-7)" },
];

const glass = "bg-surface/75 shadow-sm ring-1 ring-border/60 backdrop-blur-md";

/**
 * Sign-in and registration over AniMap's 3D island: the headline on the left and the form on the right,
 * or the form under the island on phones, where the island fills the space marked data-scene-stage.
 */
export default async function AuthLayout({ children }: { children: ReactNode }) {
  const { logoUrl } = await getPublicSettings();
  return (
    <div className="relative isolate flex min-h-dvh flex-col">
      <PawScene variant="auth" className="fixed inset-0 -z-20" />
      <div aria-hidden className="auth-tint pointer-events-none fixed inset-0 -z-10" />

      <header className="flex items-center justify-between gap-2 px-3 min-[22rem]:gap-3 min-[22rem]:px-4 pt-[calc(0.75rem+env(safe-area-inset-top))] sm:px-8 sm:pt-[calc(1.25rem+env(safe-area-inset-top))]">
        <Logo src={logoUrl} subtitle="Animal rescue map" className={`rounded-2xl py-1.5 pl-2 pr-3.5 ${glass}`} />
        <div className="flex items-center gap-2">
          <ThemeToggle className={`rounded-full ${glass}`} />
          <Link
            href="/"
            className={`inline-flex h-10 items-center gap-1.5 rounded-full px-3.5 text-sm font-medium text-foreground transition-colors duration-150 hover:bg-surface ${glass}`}
          >
            <ArrowLeft className="size-4" />
            <span className="max-[22rem]:sr-only sm:hidden">Home</span>
            <span className="max-sm:hidden">Back to site</span>
          </Link>
        </div>
      </header>

      <div className="mx-auto grid w-full max-w-7xl flex-1 gap-10 px-4 pb-10 sm:px-8 lg:grid-cols-[minmax(0,1fr)_440px] lg:items-center lg:gap-16 lg:pb-14">
        <section className="hidden self-start pt-[7vh] lg:block" aria-label="About AniMap PH">
          <p className="text-sm font-semibold uppercase tracking-[0.22em] text-primary">AniMap PH · Animal rescue map</p>
          <h2 className="font-display mt-4 max-w-xl text-5xl font-bold leading-[1.05] text-foreground xl:text-[3.5rem]">
            Every stray seen. Every rescue mapped.
          </h2>
          <ul className="mt-7 flex max-w-2xl flex-wrap gap-2.5">
            {POINTS.map((p) => (
              <li key={p.text} className={`inline-flex items-center gap-2 rounded-full py-1.5 pl-1.5 pr-3.5 text-sm font-medium text-foreground ${glass}`}>
                <span className="flex size-7 items-center justify-center rounded-full text-white" style={{ background: p.color }}>
                  <p.icon className="size-3.5" aria-hidden />
                </span>
                {p.text}
              </li>
            ))}
          </ul>
        </section>
        <main id="main" className="mx-auto w-full max-w-[440px] lg:mr-0">
          <div data-scene-stage aria-hidden className="h-[min(30vh,15rem)] lg:hidden" />
          {children}
        </main>
      </div>
    </div>
  );
}
