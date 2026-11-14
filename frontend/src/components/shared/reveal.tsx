"use client";

import {
  createElement,
  useEffect,
  useLayoutEffect,
  useRef,
  useState,
  type CSSProperties,
  type HTMLAttributes,
  type ReactNode,
} from "react";
import { useIsHydrating } from "@/hooks/use-is-hydrating";

// Cards entering in the same frame (a row of a grid) appear one after another.
let staggerIndex = 0;
let staggerReset = false;
function nextDelay() {
  if (!staggerReset) {
    staggerReset = true;
    requestAnimationFrame(() => {
      staggerIndex = 0;
      staggerReset = false;
    });
  }
  return Math.min(staggerIndex++ * 70, 350);
}

/**
 * Fades its content in as it scrolls into view. The state lives in React (not
 * in DOM attributes set from outside), so hydration always matches the server
 * HTML. Reduced-motion users see everything immediately.
 */
export function Reveal({
  as = "div",
  className,
  style,
  children,
  ...rest
}: { as?: "div" | "li" | "section"; className?: string; style?: CSSProperties; children: ReactNode } & HTMLAttributes<HTMLElement>) {
  const [node, setNode] = useState<HTMLElement | null>(null);
  const [state, setState] = useState<"idle" | "hidden" | "shown">("idle");
  const [delay, setDelay] = useState(0);
  // Server-rendered content that is already on screen stays as it is.
  const hydrating = useIsHydrating();
  const fromServer = useRef(hydrating);

  useLayoutEffect(() => {
    if (!node || state !== "idle" || window.matchMedia("(prefers-reduced-motion: reduce)").matches) return;
    const r = node.getBoundingClientRect();
    if (fromServer.current && r.top < window.innerHeight && r.bottom > 0) return;
    // Hidden before the browser paints, so this never blinks.
    setState("hidden");
  }, [node, state]);

  useEffect(() => {
    if (state !== "hidden" || !node) return;
    const io = new IntersectionObserver(
      ([entry]) => {
        if (!entry.isIntersecting) return;
        setDelay(nextDelay());
        setState("shown");
        io.disconnect();
      },
      { rootMargin: "0px 0px -6% 0px", threshold: 0.08 },
    );
    io.observe(node);
    return () => io.disconnect();
  }, [state, node]);

  return createElement(
    as,
    {
      ...rest,
      ref: setNode,
      className,
      "data-reveal": state === "idle" ? undefined : state,
      style: delay ? { ...style, "--reveal-delay": `${delay}ms` } : style,
    },
    children,
  );
}
