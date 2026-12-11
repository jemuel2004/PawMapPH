"use client";

import { useCallback, useEffect, useRef, useState } from "react";

/**
 * Seconds left, ticking down to 0. Follows the clock rather than counting ticks,
 * so it stays right in a background tab. Returns [seconds, start].
 */
export function useCountdown(initial = 0) {
  const [left, setLeft] = useState(initial);
  const end = useRef<number | null>(null);
  const running = left > 0;

  useEffect(() => {
    if (!running) return;
    end.current ??= Date.now() + initial * 1000;
    const timer = setInterval(() => {
      const seconds = Math.max(0, Math.ceil((end.current! - Date.now()) / 1000));
      if (seconds === 0) end.current = null;
      setLeft(seconds);
    }, 1000);
    return () => clearInterval(timer);
  }, [running, initial]);

  const start = useCallback((seconds: number) => {
    end.current = Date.now() + seconds * 1000;
    setLeft(seconds);
  }, []);
  return [left, start] as const;
}

/** 125 → "2:05" */
export const formatClock = (seconds: number) => `${Math.floor(seconds / 60)}:${String(seconds % 60).padStart(2, "0")}`;
