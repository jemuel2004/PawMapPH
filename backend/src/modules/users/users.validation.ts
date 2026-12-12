import { z } from "zod";
import { email, optionalPhone, requiredText } from "@pawmap/shared/validation";

const blankToMissing = (v: unknown) => (v === "" ? undefined : v);

export const createUserSchema = z.object({
  fullName: requiredText("Full name", 120, 2),
  email,
  phone: optionalPhone("Mobile number"),
  /** Written by roleValue() in shared/permissions. */
  role: z.string({ error: "Choose a role" }).max(40),
  shelterId: z.preprocess(blankToMissing, z.string().uuid("Choose a shelter").optional()),
  organization: z.preprocess(blankToMissing, z.string().trim().max(160).optional()),
});

export const userDetailsSchema = z.object({
  id: z.string().uuid(),
  fullName: requiredText("Full name", 120, 2),
  email,
  phone: optionalPhone("Mobile number"),
});

export const roleBody = z.object({ role: z.string().max(40), shelterId: z.string().uuid().nullable().default(null) });
export const statusBody = z.object({ status: z.enum(["active", "suspended", "deactivated"]), reason: z.string().max(500).default("") });
export const sensitiveBody = z.object({ allowed: z.boolean() });
