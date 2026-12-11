import { z } from "zod";

/** What every server action returns to the client. */
export type ActionResult<T = undefined> =
  | { ok: true; message?: string; data?: T; redirect?: string }
  | {
      ok: false;
      message: string;
      fieldErrors?: Record<string, string>;
      /** A reason the screen reacts to, e.g. "cooldown" or "conflict". */
      code?: string;
      /** Seconds until trying again makes sense (answered as HTTP 429). */
      retryAfter?: number;
    };

export function formToObject(fd: FormData): Record<string, unknown> {
  const obj: Record<string, unknown> = {};
  for (const [key, value] of fd.entries()) {
    if (key.startsWith("$ACTION")) continue;
    if (key.endsWith("[]")) {
      const k = key.slice(0, -2);
      const list = (obj[k] as unknown[] | undefined) ?? [];
      list.push(value);
      obj[k] = list;
    } else {
      obj[key] = value;
    }
  }
  return obj;
}

export type Parsed<T> = { success: true; data: T } | { success: false; result: ActionResult<never> };

export function parseInput<S extends z.ZodType>(schema: S, input: FormData | Record<string, unknown>): Parsed<z.infer<S>> {
  const raw = input instanceof FormData ? formToObject(input) : input;
  const parsed = schema.safeParse(raw);
  if (parsed.success) return { success: true, data: parsed.data };
  const fieldErrors: Record<string, string> = {};
  for (const issue of parsed.error.issues) {
    const key = issue.path.join(".") || "_form";
    if (!fieldErrors[key]) fieldErrors[key] = issue.message;
  }
  const count = Object.keys(fieldErrors).length;
  return {
    success: false,
    result: {
      ok: false,
      message: count === 1 ? Object.values(fieldErrors)[0] : `Please fix the ${count} highlighted fields.`,
      fieldErrors,
    },
  };
}

export type Failure = Extract<ActionResult, { ok: false }>;

export const fail = (message: string, fieldErrors?: Record<string, string>, extra?: { code?: string; retryAfter?: number }): Failure => ({
  ok: false,
  message,
  fieldErrors,
  ...extra,
});

/**
 * A refusal thrown from inside a database transaction: everything done so far is undone and
 * the person still gets the message. Use `throw refuse(...)` where `return fail(...)` can't reach.
 */
export class Refusal extends Error {
  constructor(readonly result: Failure) {
    super(result.message);
  }
}

export const refuse = (...args: Parameters<typeof fail>) => new Refusal(fail(...args));

/** The record changed since the person opened it. The screen reloads, so they see what it is now. */
export const conflict = (message: string) => refuse(message, undefined, { code: "conflict" });

/** Turns unexpected errors into a safe message and logs the details server-side. */
export function unexpected(err: unknown, context: string): Failure {
  if (err instanceof Refusal) return err.result;
  console.error(`[action] ${context}:`, err);
  const code = (err as { code?: string })?.code;
  if (code === "23505") return fail("That record already exists.");
  if (code === "23503") return fail("This item is linked to other records and can't be changed that way.");
  return fail("Something went wrong on our side and nothing was saved. Please try again.");
}
