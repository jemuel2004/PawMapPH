import { z } from "zod";
import { SERVICE_TYPE_LABELS } from "@pawmap/shared/constants";
import { listingFields, listOf } from "@/lib/shelter-write";
import { checkbox, enumOf } from "@pawmap/shared/validation";

export const serviceSchema = z.object({
  id: z.preprocess((v) => (v === "" ? undefined : v), z.coerce.number().int().positive().optional()),
  ...listingFields,
  serviceType: enumOf(SERVICE_TYPE_LABELS, "a service type"),
  is24Hours: checkbox,
  emergency: checkbox,
  servicesOffered: z.preprocess(listOf, z.array(z.string())),
  isActive: checkbox,
});

/** Body of POST /admin/shelters/:id/verification */
export const verificationBody = z.object({
  status: z.enum(["pending", "verified", "rejected", "suspended"]),
  note: z.string().max(1000).nullable().default(null),
});

export const linkManagerBody = z.object({ email: z.string().trim().min(3).max(200) });
