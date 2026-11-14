"use client";

import { toast as sonner, type ExternalToast } from "sonner";

type Options = Pick<ExternalToast, "description" | "id" | "action"> & { duration?: number };

/**
 * One toast API for the whole app, with consistent durations:
 * successes leave quickly, errors stay long enough to read, and critical
 * messages stay until dismissed. Identical errors reuse one toast (keyed by
 * message) so a repeated failure does not stack copies.
 */
export const toast = {
  success: (message: string, opts: Options = {}) => sonner.success(message, { duration: 4000, ...opts }),
  info: (message: string, opts: Options = {}) => sonner.info(message, { duration: 5000, ...opts }),
  warning: (message: string, opts: Options = {}) => sonner.warning(message, { id: opts.id ?? `warn:${message}`, duration: 7000, ...opts }),
  error: (message: string, opts: Options = {}) => sonner.error(message, { id: opts.id ?? `err:${message}`, duration: 9000, ...opts }),
  critical: (message: string, opts: Options = {}) => sonner.error(message, { id: opts.id ?? `crit:${message}`, duration: Infinity, ...opts }),
  loading: (message: string, opts: Options = {}) => sonner.loading(message, opts),
  dismiss: (id?: string | number) => sonner.dismiss(id),
};

/** Shows the right toast for a server action result. */
export function toastResult(result: { ok: boolean; message?: string }, fallbackSuccess?: string) {
  if (result.ok) {
    const msg = result.message ?? fallbackSuccess;
    if (msg) toast.success(msg);
  } else {
    toast.error(result.message ?? "Something went wrong. Please try again.");
  }
}
