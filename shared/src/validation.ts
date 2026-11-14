import { z } from "zod";
import { PH_BOUNDS } from "./constants";

const emptyToUndefined = (v: unknown) => (typeof v === "string" && v.trim() === "" ? undefined : v);

export const requiredText = (label: string, max = 500, min = 1) =>
  z
    .string({ error: `${label} is required` })
    .trim()
    .min(min, min > 1 ? `${label} needs at least ${min} characters` : `${label} is required`)
    .max(max, `${label} must be ${max} characters or fewer`);

export const optionalText = (max = 500) =>
  z.preprocess(
    emptyToUndefined,
    z.string().trim().max(max, `Must be ${max} characters or fewer`).optional(),
  ).transform((v) => v ?? null);

export const checkbox = z.preprocess((v) => v === "on" || v === "true" || v === true || v === "1", z.boolean());

export const optionalBool = z.preprocess(
  (v) => (v === "true" || v === "yes" ? true : v === "false" || v === "no" ? false : v === "" || v === undefined ? null : v),
  z.boolean().nullable(),
);

export const intField = (label: string, min: number, max: number) =>
  z.preprocess(
    emptyToUndefined,
    z.coerce
      .number({ error: `${label} must be a number` })
      .int(`${label} must be a whole number`)
      .min(min, `${label} must be at least ${min}`)
      .max(max, `${label} must be at most ${max}`),
  );

export const optionalInt = (label: string, min: number, max: number) =>
  z
    .preprocess(
      emptyToUndefined,
      z.coerce
        .number({ error: `${label} must be a number` })
        .int(`${label} must be a whole number`)
        .min(min, `${label} must be at least ${min}`)
        .max(max, `${label} must be at most ${max}`)
        .optional(),
    )
    .transform((v) => v ?? null);

export const optionalNumber = (label: string, min: number, max: number) =>
  z
    .preprocess(emptyToUndefined, z.coerce.number({ error: `${label} must be a number` }).min(min).max(max).optional())
    .transform((v) => v ?? null);

export function enumOf<T extends Record<string, string>>(map: T, label = "an option") {
  return z.enum(Object.keys(map) as [keyof T & string, ...(keyof T & string)[]], { error: `Choose ${label}` });
}

export function optionalEnum<T extends Record<string, string>>(map: T) {
  return z
    .preprocess(emptyToUndefined, z.enum(Object.keys(map) as [keyof T & string, ...(keyof T & string)[]]).optional())
    .transform((v) => v ?? null);
}

export const latitude = z.coerce
  .number({ error: "Pick a location on the map" })
  .min(PH_BOUNDS.minLat, "The location must be inside the Philippines")
  .max(PH_BOUNDS.maxLat, "The location must be inside the Philippines");

export const longitude = z.coerce
  .number({ error: "Pick a location on the map" })
  .min(PH_BOUNDS.minLng, "The location must be inside the Philippines")
  .max(PH_BOUNDS.maxLng, "The location must be inside the Philippines");

export const dateString = (label: string) =>
  z
    .string({ error: `${label} is required` })
    .regex(/^\d{4}-\d{2}-\d{2}$/, `${label} must be a valid date`)
    .refine((v) => !Number.isNaN(Date.parse(v)), `${label} must be a valid date`);

export const pastDate = (label: string) =>
  dateString(label).refine((v) => Date.parse(v) <= Date.now() + 86_400_000, `${label} can't be in the future`);

export const optionalDate = (label: string) =>
  z.preprocess(emptyToUndefined, dateString(label).optional()).transform((v) => v ?? null);

/** Philippine mobile (09xx / +639xx) or landline numbers. */
export const phoneNumber = (label = "Phone number") =>
  z
    .string({ error: `${label} is required` })
    .trim()
    .transform((v) => v.replace(/[\s()-]/g, ""))
    .refine((v) => /^(\+?63|0)\d{9,10}$/.test(v), `Enter a valid ${label.toLowerCase()}, e.g. 0917 123 4567`);

export const optionalPhone = (label = "Phone number") =>
  z.preprocess(emptyToUndefined, phoneNumber(label).optional()).transform((v) => v ?? null);

export const email = z.string({ error: "Email is required" }).trim().toLowerCase().email("Enter a valid email address").max(200);

export const optionalUrl = z
  .preprocess(emptyToUndefined, z.string().trim().max(500).optional())
  .transform((v) => (v ? (/^https?:\/\//i.test(v) ? v : `https://${v}`) : null))
  .refine((v) => v === null || /^https?:\/\/[^\s.]+\.[^\s]+$/i.test(v), "Enter a valid web address");

export const password = z
  .string({ error: "Password is required" })
  .min(8, "Use at least 8 characters")
  .max(200, "Password is too long")
  .refine((v) => /[A-Za-z]/.test(v) && /\d/.test(v), "Use both letters and numbers");

export const idList = z.preprocess(
  (v) => (Array.isArray(v) ? v : typeof v === "string" && v ? v.split(",") : []),
  z.array(z.string().trim().min(1)).max(500),
);

export const uuid = z.string().uuid("Invalid reference");
