"use client";

import Link from "next/link";
import { useRouter } from "next/navigation";
import { useState, useTransition } from "react";
import type { CodeChallenge } from "@pawmap/shared/types";
import { cancelSignInAction, resendCodeAction, verifyCodeAction } from "@/actions/auth";
import { AuthSuccess, CooldownNotice } from "@/components/forms/auth-bits";
import { CodeForm } from "@/components/forms/code-form";
import { buttonClass } from "@/components/ui/button";
import { useCountdown } from "@/hooks/use-countdown";

export function VerifyForm({ challenge }: { challenge: CodeChallenge }) {
  const router = useRouter();
  const [done, setDone] = useState(false);
  // Set when the last try for the code was wrong: the step is over and signing in is paused.
  const [locked, setLocked] = useState(false);
  const [paused, startPause] = useCountdown();
  const [leaving, startLeaving] = useTransition();

  if (locked) {
    return (
      <div className="mt-6 space-y-5">
        {paused > 0 ? <CooldownNotice seconds={paused} /> : <p className="text-sm">The pause is over. You can sign in again now.</p>}
        <Link href="/login" className={buttonClass("secondary", "md", "w-full")}>Back to sign in</Link>
      </div>
    );
  }
  return (
    <div className="mt-6">
      {done && <AuthSuccess title="You're signed in" text="Opening your page…" />}
      <CodeForm
        {...challenge}
        submitLabel="Verify and sign in"
        action={verifyCodeAction}
        resend={resendCodeAction}
        replace
        onSuccess={() => setDone(true)}
        onFailure={(result) => {
          if (result.code === "start_again") router.replace("/login");
          if (result.code !== "cooldown" || !result.retryAfter) return false;
          startPause(result.retryAfter);
          setLocked(true);
          return true;
        }}
      />
      <p className="mt-6 border-t border-border pt-5 text-sm text-muted-foreground">
        Nothing arrived? Look in your spam folder, or{" "}
        <button type="button" disabled={leaving} onClick={() => startLeaving(() => cancelSignInAction())} className="link-grow font-medium text-primary">
          sign in with another account
        </button>
        .
      </p>
    </div>
  );
}
