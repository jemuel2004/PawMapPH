import Link from "next/link";
import type { ReactNode } from "react";
import { ArrowLeft, BellRing, HeartHandshake, MapPinned, PawPrint } from "lucide-react";
import { Logo } from "@/components/shared/brand";
import { getPublicSettings } from "@/services/settings";

const POINTS = [
  { icon: MapPinned, text: "Report an animal in need and follow the rescue step by step." },
  { icon: BellRing, text: "Get notified when a rescuer responds or your pet is matched." },
  { icon: HeartHandshake, text: "Apply to adopt from verified shelters near you." },
];

/** Sign-in and registration: a brand panel beside the form on wide screens, the form alone on phones. */
export default async function AuthLayout({ children }: { children: ReactNode }) {
  const { logoUrl } = await getPublicSettings();
  return (
    <div className="grid min-h-dvh lg:grid-cols-[1.05fr_1fr]">
      <aside className="on-nav relative isolate hidden overflow-hidden bg-nav bg-[linear-gradient(155deg,var(--nav-deep),var(--nav)_70%)] p-12 lg:flex lg:flex-col lg:justify-between xl:p-16">
        <PawPrint aria-hidden className="pointer-events-none absolute -bottom-16 -right-16 -z-10 size-96 -rotate-12 text-white/[0.04]" />
        <Logo src={logoUrl} className="self-start" />
        <div>
          <h2 className="font-display max-w-md text-4xl font-semibold leading-[1.1] xl:text-5xl">
            Every report puts an animal on someone&apos;s radar.
          </h2>
          <ul className="mt-9 space-y-4">
            {POINTS.map((p) => (
              <li key={p.text} className="flex max-w-md items-start gap-3.5 text-base text-muted-foreground">
                <span className="flex size-9 shrink-0 items-center justify-center rounded-xl bg-surface-muted text-primary">
                  <p.icon className="size-[18px]" aria-hidden />
                </span>
                <span className="pt-1">{p.text}</span>
              </li>
            ))}
          </ul>
        </div>
        <p className="text-xs text-subtle-foreground">Animal rescue and geographic information system for the Philippines</p>
      </aside>

      <div className="relative flex flex-col items-center justify-center px-4 py-10 sm:py-14">
        <header className="contents">
          <Link
            href="/"
            className="absolute left-4 top-[calc(1rem+env(safe-area-inset-top))] inline-flex items-center gap-1.5 rounded-lg px-2.5 py-1.5 text-sm text-muted-foreground transition-colors duration-150 hover:bg-surface-muted hover:text-foreground sm:left-6"
          >
            <ArrowLeft className="size-4" /> Back to site
          </Link>
          <Logo className="mb-8 mt-8 lg:hidden" src={logoUrl} />
        </header>
        <main id="main" className="w-full max-w-[420px]">
          {children}
        </main>
      </div>
    </div>
  );
}
