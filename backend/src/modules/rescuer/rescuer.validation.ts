import { z } from "zod";
import { RESCUER_AVAILABILITY_LABELS } from "@pawmap/shared/constants";
import { enumOf, intField, optionalPhone, optionalText, requiredText } from "@pawmap/shared/validation";

export const profileSchema = z.object({
  fullName: requiredText("Name", 120, 2),
  phone: optionalPhone(),
  organization: optionalText(120),
  baseAddress: optionalText(200),
  latitude: z.preprocess((v) => (v === "" ? undefined : v), z.coerce.number().optional()),
  longitude: z.preprocess((v) => (v === "" ? undefined : v), z.coerce.number().optional()),
  coverage: intField("Coverage", 1, 200),
  availability: enumOf(RESCUER_AVAILABILITY_LABELS, "your availability"),
  skills: z.preprocess((v) => (Array.isArray(v) ? v : v ? [v] : []), z.array(z.string()).max(20)),
});

export const availabilityBody = z.object({ availability: z.enum(["available", "busy", "off_duty"]) });
