"use client";

import Link from "next/link";
import { RotateCcw, TriangleAlert } from "lucide-react";
import { useEffect } from "react";
import { Button, buttonClass } from "@/components/ui/button";
import { StatusScreen } from "./status-screen";

/** What every error boundary shows: the page failed, the data is safe, try again. */
export function ErrorView({ error, reset, compact, home = "/" }: { error: Error & { digest?: string }; reset: () => void; compact?: boolean; home?: string }) {
  useEffect(() => {
    console.error(error);
  }, [error]);

  return (
    <StatusScreen
      compact={compact}
      icon={<TriangleAlert className="text-warning-foreground" />}
      title="This page didn't load"
      text="Something went wrong on our side. Your data is safe. Try again in a moment."
      detail={error.digest ? <p className="font-mono text-xs text-subtle-foreground">Reference: {error.digest}</p> : undefined}
    >
      <Button onClick={reset}>
        <RotateCcw /> Try again
      </Button>
      <Link href={home} className={buttonClass("secondary", "md")}>
        {home === "/" ? "Go home" : "Back to dashboard"}
      </Link>
    </StatusScreen>
  );
}
