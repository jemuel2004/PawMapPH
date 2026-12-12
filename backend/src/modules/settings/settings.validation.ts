import { z } from "zod";
import { MAIL_PROVIDERS, MAIL_SECURITY, TWO_FACTOR_POLICIES } from "@pawmap/shared/settings";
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

const HOST = /^(?=.{1,253}$)(?:[a-z0-9](?:[a-z0-9-]{0,61}[a-z0-9])?\.)*[a-z0-9](?:[a-z0-9-]{0,61}[a-z0-9])?$|^\d{1,3}(?:\.\d{1,3}){3}$/i;

/** The Email settings page. An empty password keeps the saved one. */
export const mailSchema = z.object({
  provider: z.enum(MAIL_PROVIDERS.map((p) => p.id) as [string, ...string[]], { error: "Choose a mail service" }),
  host: requiredText("Server", 253).toLowerCase().refine((v) => HOST.test(v), "Enter a server name such as smtp.example.com"),
  port: intField("Port", 1, 65535),
  security: enumOf(MAIL_SECURITY, "how the connection is encrypted"),
  user: optionalText(254),
  password: z.preprocess((v) => (typeof v === "string" ? v.trim() : v), z.string().max(500, "Must be 500 characters or fewer").optional()).transform((v) => v || null),
  from: email,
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
