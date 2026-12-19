"use client";

import { RotateCcw, ServerOff, TriangleAlert } from "lucide-react";
import { useEffect, useState, useTransition } from "react";
import { Button, buttonClass } from "@/components/ui/button";
import { isNoAnswer, LONG_WAIT_MS, waitForApi } from "@/utils/no-answer";
import { LoadingScreen } from "./loading-screen";
import { StatusScreen } from "./status-screen";

/** What Next.js hands to an error.tsx. `retry` fetches the page again; `reset`, which it also offers, shows the same failed answer again. */
export type ErrorProps = { error: Error & { digest?: string }; retry: () => void };

/** When the page was loaded again by itself, so that a page that keeps failing isn't retried forever. */
let automaticTries: number[] = [];
const mayTryAgain = () => {
  automaticTries = automaticTries.filter((at) => at > Date.now() - 10 * 60_000);
  return automaticTries.length < 3 && Boolean(automaticTries.push(Date.now()));
};

/**
 * True while the page is waiting for a sleeping or restarting server. Once the server answers, the page loads
 * again by itself, also when that takes so long that the screen already says the server isn't answering.
 */
function useWaking(error: ErrorProps["error"], retry: () => void) {
  const noAnswer = isNoAnswer(error);
  const [gaveUpOn, setGaveUpOn] = useState<Error | null>(null);
  useEffect(() => {
    if (!noAnswer) return;
    const stop = new AbortController();
    const long = setTimeout(() => setGaveUpOn(error), LONG_WAIT_MS);
    void waitForApi(stop.signal).then((up) => {
      if (!up || stop.signal.aborted) return;
      if (mayTryAgain()) retry();
      else setGaveUpOn(error);
    });
    return () => {
      stop.abort();
      clearTimeout(long);
    };
  }, [noAnswer, error, retry]);
  return noAnswer && gaveUpOn !== error;
}

/** What every error boundary shows: the page failed, the data is safe, try again. If the server was only asleep, it waits for it instead. */
export function ErrorView({ error, retry, compact, home = "/" }: ErrorProps & { compact?: boolean; home?: string }) {
  const [trying, startTrying] = useTransition();
  const waking = useWaking(error, retry);

  useEffect(() => {
    console.error(error);
  }, [error]);

  if (waking) return <LoadingScreen waking compact={compact} />;

  const noAnswer = isNoAnswer(error);
  const tryAgain = () => {
    automaticTries = [];
    startTrying(() => retry());
  };
  return (
    <StatusScreen
      compact={compact}
      icon={noAnswer ? <ServerOff className="text-warning-foreground" /> : <TriangleAlert className="text-warning-foreground" />}
      title={noAnswer ? "The server isn't answering" : "This page didn't load"}
      text={noAnswer ? "It may still be starting. Your data is safe. Try again in a moment." : "Something went wrong on our side. Your data is safe. Try again in a moment."}
      detail={error.digest && !noAnswer ? <p className="font-mono text-xs text-subtle-foreground">Reference: {error.digest}</p> : undefined}
    >
      <Button onClick={tryAgain} loading={trying}>
        {!trying && <RotateCcw />} Try again
      </Button>
      {/* A full page load: a link within the app would leave this screen up when the visitor is already on that page. */}
      <a href={home} className={buttonClass("secondary", "md")}>
        {home === "/" ? "Go home" : "Back to dashboard"}
      </a>
    </StatusScreen>
  );
}
