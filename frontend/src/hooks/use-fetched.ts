"use client";

import { useEffect, useState } from "react";

type Answer<T> = { data: T; problem?: undefined } | { data?: undefined; problem: string };

/**
 * Loads JSON from the API for a card or a list that opens on demand (pages load theirs on the
 * server). `problem` says why there is no data; `reload` asks again. Nothing is loaded while the
 * address is null, and an answer that arrives after the address changed is ignored.
 */
export function useFetched<T>(url: string | null) {
  const [attempt, setAttempt] = useState(0);
  const request = url && `${attempt} ${url}`;
  // Tagged with the request it answers, so a new address counts as loading at once.
  const [latest, setLatest] = useState<{ request: string; answer: Answer<T> } | null>(null);

  useEffect(() => {
    if (!url || !request) return;
    let alive = true;
    const finish = (answer: Answer<T>) => alive && setLatest({ request, answer });
    fetch(url, { signal: AbortSignal.timeout(20_000) })
      .then(async (res) => {
        const body = await res.json().catch(() => null);
        if (res.ok && body !== null) finish({ data: body as T });
        else finish({ problem: typeof body?.error === "string" ? body.error : "This couldn't be loaded right now." });
      })
      .catch(() => finish({ problem: "We couldn't reach the server. Check your connection." }));
    return () => {
      alive = false;
    };
  }, [url, request]);

  const answer = latest && latest.request === request ? latest.answer : undefined;
  return { data: answer?.data, problem: answer?.problem, reload: () => setAttempt((n) => n + 1) };
}
