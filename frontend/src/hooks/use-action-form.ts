"use client";

import { useRouter } from "next/navigation";
import { useCallback, useRef, useState, useTransition, type FormEvent } from "react";
import { flushSync } from "react-dom";
import type { ActionResult } from "@pawmap/shared/action";
import { toast } from "@/utils/toast";

type Options<T> = {
  successMessage?: string;
  resetOnSuccess?: boolean;
  onSuccess?: (result: Extract<ActionResult<T>, { ok: true }>) => void;
  /** Called with a refusal. Return true when the form shows it itself, so no toast repeats it. */
  onFailure?: (result: Extract<ActionResult<T>, { ok: false }>) => boolean | void;
  /** Adds values that are not plain inputs (e.g. uploaded photo ids). */
  extend?: (fd: FormData) => void;
  /** Go to the result's redirect without a history entry for this page (e.g. after signing in). */
  replace?: boolean;
};

/** Whether the form itself says all of this, next to the fields. */
function isWritten(form: HTMLFormElement, errors: Record<string, string>) {
  const alerts = new Set([...form.querySelectorAll("[role=alert]")].map((el) => el.textContent?.trim()));
  return Object.values(errors).every((message) => alerts.has(message.trim()));
}

/** The control to go to for a field: its own, or the first one inside a group marked with its name. */
function controlOf(form: HTMLFormElement, name: string) {
  const usable = ":is(input, select, textarea, button):not([type=hidden], :disabled)";
  return form.querySelector<HTMLElement>(`${usable}:is([name="${name}"], [name="${name}[]"])`)
    ?? form.querySelector<HTMLElement>(`[data-field="${name}"] ${usable}`);
}

/**
 * Submits a form to a server action without React's automatic form reset,
 * so typed values survive validation errors. Says the real outcome once: at
 * the fields it concerns (focusing the first one), otherwise as a toast.
 */
export function useActionForm<T = undefined>(
  action: (fd: FormData) => Promise<ActionResult<T>>,
  options: Options<T> = {},
) {
  const router = useRouter();
  const [pending, startTransition] = useTransition();
  const [errors, setErrors] = useState<Record<string, string>>({});
  // The message of this form's last refusal, so its toast can go once the form succeeds.
  const lastError = useRef<string | null>(null);

  const onSubmit = useCallback(
    (e: FormEvent<HTMLFormElement>) => {
      e.preventDefault();
      if (pending) return;
      const form = e.currentTarget;
      const fd = new FormData(form);
      options.extend?.(fd);
      startTransition(async () => {
        let result: ActionResult<T>;
        try {
          result = await action(fd);
        } catch {
          toast.error("We couldn't reach the server, so nothing was saved.", {
            description: "Check your connection and try again.",
          });
          return;
        }
        if (result.ok) {
          setErrors({});
          if (lastError.current) toast.dismiss(`err:${lastError.current}`);
          lastError.current = null;
          const message = result.message ?? options.successMessage;
          if (message) toast.success(message);
          if (options.resetOnSuccess) form.reset();
          options.onSuccess?.(result);
          // The only navigation after an action. The action already re-rendered this page
          // (services/actions.ts), so a second router.refresh() or push would race this one.
          if (result.redirect) {
            if (options.replace) router.replace(result.redirect);
            else router.push(result.redirect);
          }
        } else {
          const names = Object.keys(result.fieldErrors ?? {});
          // A single field gets the whole message. Written before the focus moves there, so a
          // screen reader reads the field together with what is wrong.
          const fieldErrors = names.length === 1 ? { [names[0]]: result.message } : (result.fieldErrors ?? {});
          flushSync(() => setErrors(fieldErrors));
          const atTheFields = names.length > 0 && isWritten(form, fieldErrors);
          // One message at a time: the newest refusal replaces the one before it.
          if (lastError.current && (atTheFields || lastError.current !== result.message)) toast.dismiss(`err:${lastError.current}`);
          lastError.current = null;
          if (options.onFailure?.(result) !== true && !atTheFields) {
            toast.error(result.message);
            lastError.current = result.message;
          }
          const first = names[0];
          if (first) {
            const el = controlOf(form, first);
            el?.focus({ preventScroll: true });
            (el?.closest("[data-field]") ?? el)?.scrollIntoView({ block: "center", behavior: "smooth" });
          }
        }
      });
    },
    [action, options, pending, router],
  );

  /**
   * Props to spread on an input so it shows its error and clears it on edit, and so its Field's
   * hint or error is read with it. `id` (default: the name) must match the Field's htmlFor; pass
   * one when two forms on a page share a field name.
   */
  const field = useCallback(
    (name: string, id: string = name) => ({
      name,
      id,
      "aria-invalid": errors[name] ? true : undefined,
      "aria-describedby": `${id}-${errors[name] ? "error" : "hint"}`,
      onInput: () => {
        if (errors[name]) setErrors(({ [name]: _removed, ...rest }) => rest);
      },
    }),
    [errors],
  );

  return { onSubmit, pending, errors, setErrors, field };
}
