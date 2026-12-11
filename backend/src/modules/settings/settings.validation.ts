import { z } from "zod";
import { TWO_FACTOR_POLICIES } from "@pawmap/shared/settings";
import { checkbox, email, enumOf, intField, optionalText, requiredText } from "@pawmap/shared/validation";

export const systemSettingsSchema = z.object({
  siteName: requiredText("Site name", 60, 2),
  contactEmail: email,
  hotline: optionalText(40),
  registrationOpen: checkbox,
  rescueAutoApprove: checkbox,
  lostFoundReview: checkbox,
  sensitiveGridKm: intField("Grid size", 1, 50),
  publicPrecisionM: intField("Precision", 50, 5000),
  obsRadius: intField("Distance", 1, 5000),
  obsDays: intField("Days", 0, 30),
  rescueRadius: intField("Distance", 10, 10000),
  rescueHours: intField("Hours", 1, 720),
  importMaxMb: intField("File size", 1, 2000),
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
