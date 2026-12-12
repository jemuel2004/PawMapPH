import { z } from "zod";
import { TWO_FACTOR_POLICIES } from "@pawmap/shared/settings";
import { checkbox, email, enumOf, intField, optionalText, requiredText } from "@pawmap/shared/validation";

/** Each part of the system settings is saved from its own page; a form names its part in "section". */
export const settingsSections = {
  organization: z.object({
    siteName: requiredText("Site name", 60, 2),
    contactEmail: email,
    hotline: optionalText(40),
  }),
  moderation: z.object({
    registrationOpen: checkbox,
    rescueAutoApprove: checkbox,
    lostFoundReview: checkbox,
  }),
  privacy: z.object({
    sensitiveGridKm: intField("Grid size", 1, 50),
    publicPrecisionM: intField("Precision", 50, 5000),
  }),
  quality: z.object({
    obsRadius: intField("Distance", 1, 5000),
    obsDays: intField("Days", 0, 30),
    rescueRadius: intField("Distance", 10, 10000),
    rescueHours: intField("Hours", 1, 720),
    importMaxMb: intField("File size", 1, 2000),
  }),
};
export type SettingsSection = keyof typeof settingsSections;

/** All parts at once, for callers that don't name a section. */
export const systemSettingsSchema = settingsSections.organization
  .extend(settingsSections.moderation.shape)
  .extend(settingsSections.privacy.shape)
  .extend(settingsSections.quality.shape);

/** The Email settings page: a Gmail address and its app password. An empty password keeps the saved one. */
export const mailSchema = z.object({
  gmail: email,
  // Google shows an app password in groups of four letters; the spaces aren't part of it.
  password: z
    .preprocess((v) => (typeof v === "string" ? v.replace(/\s+/g, "") : v), z.string().max(100, "Must be 100 characters or fewer").optional())
    .transform((v) => v || null),
});

export const securitySchema = z.object({
  maxAttempts: intField("Tries", 3, 10),
  cooldownMinutes: intField("Pause", 5, 15),
  twoFactor: enumOf(TWO_FACTOR_POLICIES, "who needs a code"),
  loginAlerts: checkbox,
});

export const backupSchema = z.object({ daily: checkbox, keep: intField("Backups kept", 1, 365) });

export const categorySchema = z.object({
  id: z.preprocess((v) => (v === "" ? undefined : v), z.coerce.number().int().positive().optional()),
  name: requiredText("Name", 60, 2),
  description: optionalText(300),
  kind: z.enum(["wildlife", "domestic"], { error: "Choose wildlife or domestic" }),
  taxonGroups: optionalText(300),
  sortOrder: intField("Order", 0, 999),
  isActive: checkbox,
});
