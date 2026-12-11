"use client";

import { useRef, useState, useTransition } from "react";
import type { ActionResult } from "@pawmap/shared/action";
import { Button } from "@/components/ui/button";
import { Field, Input } from "@/components/ui/form-controls";
import { useActionForm } from "@/hooks/use-action-form";
import { formatClock, useCountdown } from "@/hooks/use-countdown";
import { toast } from "@/utils/toast";

type Failure = Extract<ActionResult, { ok: false }>;

/**
 * Asks for the six digits from an email. The code is checked as soon as it is
 * complete, and another one can be sent after a short wait.
 */
export function CodeForm({ email, resendIn, preview, submitLabel, action, resend, onSuccess, onFailure, disabled, replace }: {
  email: string;
  resendIn: number;
  preview: boolean;
  submitLabel: string;
  action: (fd: FormData) => Promise<ActionResult>;
  resend: () => Promise<ActionResult<{ resendIn: number }>>;
  onSuccess?: (result: Extract<ActionResult, { ok: true }>) => void;
  onFailure?: (result: Failure) => boolean | void;
  disabled?: boolean;
  replace?: boolean;
}) {
  const form = useRef<HTMLFormElement>(null);
  const [code, setCode] = useState("");
  const [wait, startWait] = useCountdown(resendIn);
  const [sending, startSending] = useTransition();
  const { onSubmit, pending, errors, field } = useActionForm(action, {
    replace,
    onSuccess,
    onFailure: (result) => {
      setCode("");
      return onFailure?.(result);
    },
  });
  const input = field("code", "one-time-code");

  const sendAgain = () =>
    startSending(async () => {
      const result = await resend().catch(() => null);
      if (!result) return void toast.error("We couldn't reach the server. Check your connection and try again.");
      if (result.ok) {
        toast.success(result.message ?? "We sent you a new code.");
        startWait(result.data?.resendIn ?? 60);
        setCode("");
      } else {
        if (onFailure?.(result) !== true) toast.error(result.message);
        if (result.code === "code_wait" && result.retryAfter) startWait(result.retryAfter);
      }
    });

  return (
    <form ref={form} method="post" onSubmit={onSubmit} className="space-y-4" noValidate>
      <Field
        label="6-digit code"
        htmlFor="one-time-code"
        error={errors.code}
        hint={preview ? "No mail server is set up, so the code is in the API's terminal window." : `Sent to ${email}. It works for 10 minutes.`}
      >
        <Input
          {...input}
          value={code}
          onChange={(e) => {
            const digits = e.currentTarget.value.replace(/\D/g, "").slice(0, 6);
            setCode(digits);
            // Complete, typed or pasted: no need to reach for the button.
            if (digits.length === 6 && digits !== code) setTimeout(() => form.current?.requestSubmit(), 0);
          }}
          type="text"
          inputMode="numeric"
          autoComplete="one-time-code"
          autoFocus
          required
          disabled={disabled}
          readOnly={pending}
          className="h-12 max-w-56 text-center font-mono text-xl tracking-[0.35em]"
        />
      </Field>
      <div className="flex flex-wrap items-center gap-3">
        <Button type="submit" loading={pending} disabled={disabled || code.length < 6}>{submitLabel}</Button>
        <Button variant="ghost" size="sm" onClick={sendAgain} loading={sending} disabled={disabled || wait > 0}>
          {wait > 0 ? <>New code in <span className="tabular-nums">{formatClock(wait)}</span></> : "Send a new code"}
        </Button>
      </div>
    </form>
  );
}
