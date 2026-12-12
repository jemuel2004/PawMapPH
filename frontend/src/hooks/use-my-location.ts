"use client";

import { useCallback, useEffect, useRef, useState } from "react";
import { toast } from "@/utils/toast";

export type Position = { lat: number; lng: number; accuracy: number };
type Problem = { code: number };

// The browser's own codes are 1 (blocked), 2 (unavailable) and 3 (took too long).
const NOT_SUPPORTED = 0;
const NO_ANSWER = 4;
const NO_ANSWER_MS = 20_000;

/** Why the browser didn't share a location, and what to do about it. */
export function locationProblem({ code }: Problem): [title: string, advice: string] {
  if (!window.isSecureContext) return ["Location needs a secure connection", "Open PawMap over https (or on this computer at localhost) to use your location."];
  if (code === NOT_SUPPORTED) return ["Your browser can't share its location", "Search for a place instead."];
  if (code === NO_ANSWER) return ["Your browser hasn't shared your location", "If it is asking for permission, choose Allow."];
  if (code === 1) return ["Location access is blocked", "Allow location for this site in your browser settings, then try again."];
  if (code === 3) return ["Finding your location took too long", "Move to an open area or check that location services are on."];
  return ["Your location isn't available right now", "Check that location services are on, or search for a place instead."];
}

export function locationError(problem: Problem) {
  const [title, description] = locationProblem(problem);
  toast.warning(title, { description });
}

/**
 * Asks the browser where the viewer is. Its time limit doesn't run while it asks for permission, and
 * some browsers never answer when that question is dismissed, so a problem is reported after a while
 * anyway. An answer that comes later still counts, until `cancel` or the next `locate`.
 *
 * `coarse` is quicker, for when the neighbourhood is enough.
 */
export function useMyLocation({ coarse = false } = {}) {
  const [locating, setLocating] = useState(false);
  const turn = useRef(0);

  const cancel = useCallback(() => {
    turn.current++;
    setLocating(false);
  }, []);
  useEffect(() => () => void turn.current++, []);

  const locate = useCallback((onFound: (position: Position) => void, onProblem: (problem: Problem) => void = locationError) => {
    const mine = ++turn.current;
    const settle = (then: () => void) => {
      if (turn.current !== mine) return;
      window.clearTimeout(slow);
      setLocating(false);
      then();
    };
    const fail = (problem: Problem) => settle(() => onProblem(problem));
    const slow = window.setTimeout(() => fail({ code: NO_ANSWER }), NO_ANSWER_MS);
    if (!("geolocation" in navigator)) return fail({ code: NOT_SUPPORTED });
    setLocating(true);
    navigator.geolocation.getCurrentPosition(
      ({ coords }) => settle(() => onFound({ lat: coords.latitude, lng: coords.longitude, accuracy: coords.accuracy })),
      fail,
      { enableHighAccuracy: !coarse, timeout: 12_000, maximumAge: coarse ? 300_000 : 60_000 },
    );
  }, [coarse]);

  return { locating, locate, cancel };
}
