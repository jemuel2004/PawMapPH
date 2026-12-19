import type { CSSProperties } from "react";
import { Bird, Cat, Dog, Fish, Rabbit, Turtle } from "lucide-react";
import { cn } from "@/utils";
import { LogoMark } from "./brand";

// Around the pin, clockwise from the top, in the map's marker colors.
const ANIMALS = [
  { icon: Dog, color: "var(--series-2)" },
  { icon: Bird, color: "var(--series-1)" },
  { icon: Turtle, color: "var(--series-3)" },
  { icon: Cat, color: "var(--series-5)" },
  { icon: Fish, color: "var(--series-7)" },
  { icon: Rabbit, color: "var(--series-4)" },
];

const WAKING = "Waking up the server";
const HOW_LONG = "This can take about a minute.";

/**
 * The screen people see while AniMap opens (app/layout.tsx): the pin, with animals popping up around it.
 * If the wait goes on, a note says why. `waking` shows that note from the start: the error screen uses it
 * while it waits for a sleeping server. `compact` fits inside a page frame, under the header.
 * Everything moves with CSS alone (globals.css .opening-*), so it runs before any script has loaded.
 */
export function LoadingScreen({ waking, compact }: { waking?: boolean; compact?: boolean }) {
  return (
    <div
      role="status"
      aria-label="Loading"
      data-waking={waking || undefined}
      className={cn("opening flex flex-col items-center justify-center px-4 text-center", compact ? "min-h-[65vh] py-10" : "min-h-dvh py-12")}
    >
      <div className="opening-spot" aria-hidden>
        <span className="opening-ping" />
        <span className="opening-ping" />
        {ANIMALS.map(({ icon: Icon, color }, i) => (
          <span key={i} className="opening-place" style={{ "--turn": `${i * 60}deg`, "--i": i } as CSSProperties}>
            <span className="opening-animal" style={{ background: color }}>
              <Icon />
            </span>
          </span>
        ))}
        <LogoMark className="opening-pin" />
      </div>
      {!compact && (
        <p className="font-display mt-7 text-3xl font-bold leading-none text-foreground" aria-hidden>
          AniMap<span className="text-base font-semibold text-primary"> PH</span>
        </p>
      )}
      <span className="opening-bar mt-6" aria-hidden>
        <span />
      </span>
      <div className={cn("mt-5 text-sm", !waking && "opening-note")}>
        <p className="font-semibold text-foreground">{WAKING}</p>
        <p className="mt-0.5 text-muted-foreground">{HOW_LONG}</p>
      </div>
      <span className="sr-only">Loading…</span>
    </div>
  );
}

/** The same note for a page inside the site: a small label under its placeholder, once the wait goes on. */
export function WakingNote() {
  return (
    <p className="opening-note pointer-events-none fixed inset-x-4 bottom-[calc(1.25rem+var(--mobile-bottom-ui,0px)+env(safe-area-inset-bottom))] z-30 mx-auto w-fit rounded-full border border-border bg-surface px-4 py-2 text-center text-sm text-muted-foreground shadow-md">
      <span className="font-semibold text-foreground">{WAKING}.</span> {HOW_LONG}
    </p>
  );
}
