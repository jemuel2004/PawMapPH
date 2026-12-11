"use client";

import { useRouter } from "next/navigation";
import { useCallback, useRef, useState, useTransition, type FormEvent } from "react";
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

/**
 * Submits a form to a server action without React's automatic form reset,
 * so typed values survive validation errors. Shows one toast with the real
 * outcome and focuses the first invalid field.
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
          const fieldErrors = result.fieldErrors ?? {};
          setErrors(fieldErrors);
          // One message at a time: the newest refusal replaces the one before it.
          if (lastError.current && lastError.current !== result.message) toast.dismiss(`err:${lastError.current}`);
          lastError.current = null;
          if (options.onFailure?.(result) !== true) {
            toast.error(result.message);
            lastError.current = result.message;
          }
          const first = Object.keys(fieldErrors)[0];
          if (first) {
            const el = form.querySelector<HTMLElement>(`[name="${first}"], [name="${first}[]"], [data-field="${first}"]`);
            el?.focus({ preventScroll: true });
            el?.scrollIntoView({ block: "center", behavior: "smooth" });
          }
        }
      });
    },
    [action, options, pending, router],
  );

  /**
   * Props to spread on an input so it shows its error and clears it on edit. `id` (default: the
   * name) must match the Field's htmlFor; pass one when two forms on a page share a field name.
   */
  const field = useCallback(
    (name: string, id: string = name) => ({
      name,
      id,
      "aria-invalid": errors[name] ? true : undefined,
      "aria-describedby": errors[name] ? `${id}-error` : undefined,
      onInput: () => {
        if (errors[name]) setErrors(({ [name]: _removed, ...rest }) => rest);
      },
    }),
    [errors],
  );

  return { onSubmit, pending, errors, setErrors, field };
}
