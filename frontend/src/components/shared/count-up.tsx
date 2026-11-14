"use client";

import { useEffect, useLayoutEffect, useRef, useState } from "react";
import { useIsHydrating } from "@/hooks/use-is-hydrating";

// "₱1,250.50", "119K", "87%", "3.2 km": optional sign or currency, the number, optional suffix.
// Text that starts with words (a date such as "Oct 30") is left as it is.
const PARTS = /^([^\dA-Za-z-]{0,3})(-?[\d,]*\.?\d+)([\s\S]*)$/;

function parse(text: string) {
  const m = PARTS.exec(text);
  if (!m) return null;
  const digits = m[2].replace(/,/g, "");
  const value = Number(digits);
  if (!Number.isFinite(value) || value === 0) return null;
  const decimals = digits.includes(".") ? digits.length - digits.indexOf(".") - 1 : 0;
  const format = new Intl.NumberFormat("en-PH", { minimumFractionDigits: decimals, maximumFractionDigits: decimals, useGrouping: m[2].includes(",") });
  return { prefix: m[1], suffix: m[3], value, at: (n: number) => `${m[1]}${format.format(n)}${m[3]}` };
}

const DURATION = 900;
const easeOut = (t: number) => 1 - (1 - t) ** 3;

/**
 * A figure that counts up to its value the first time it is seen. Takes the
 * already-formatted text ("119K", "1,204", "87%") so the server and the final
 * frame show exactly the same thing. Figures that were already on screen when
 * the page loaded are left alone, as are all of them under reduced motion.
 */
export function CountUp({ text, className }: { text: string; className?: string }) {
  const ref = useRef<HTMLSpanElement>(null);
  const hydrating = useIsHydrating();
  const fromServer = useRef(hydrating);
  const [shown, setShown] = useState<string | null>(null);
  const [armed, setArmed] = useState(false);

  // Decide before the first paint, so a figure about to count never flashes its final value.
  useLayoutEffect(() => {
    const el = ref.current;
    const parsed = parse(text);
    if (!el || !parsed || window.matchMedia("(prefers-reduced-motion: reduce)").matches) return;
    const r = el.getBoundingClientRect();
    const onScreen = r.top < window.innerHeight && r.bottom > 0;
    if (fromServer.current && onScreen) return;
    setShown(parsed.at(0));
    setArmed(true);
  }, [text]);

  useEffect(() => {
    const el = ref.current;
    const parsed = parse(text);
    if (!armed || !el || !parsed) return;
    let frame = 0;
    const io = new IntersectionObserver(
      ([entry]) => {
        if (!entry.isIntersecting) return;
        io.disconnect();
        const start = performance.now();
        const tick = (now: number) => {
          const t = Math.min(1, (now - start) / DURATION);
          if (t === 1) {
            setShown(null);
            setArmed(false);
            return;
          }
          setShown(parsed.at(parsed.value * easeOut(t)));
          frame = requestAnimationFrame(tick);
        };
        frame = requestAnimationFrame(tick);
      },
      { threshold: 0.4 },
    );
    io.observe(el);
    return () => {
      io.disconnect();
      cancelAnimationFrame(frame);
    };
  }, [armed, text]);

  return (
    <span ref={ref} className={className} style={{ fontVariantNumeric: "tabular-nums" }}>
      {/* Screen readers always get the real figure, not the frames in between. */}
      {shown === null ? text : (
        <>
          <span aria-hidden>{shown}</span>
          <span className="sr-only">{text}</span>
        </>
      )}
    </span>
  );
}
