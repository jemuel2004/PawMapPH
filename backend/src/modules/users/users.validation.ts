import { z } from "zod";

export const roleBody = z.object({
  role: z.enum(["admin", "client", "rescuer", "shelter_manager"]),
  shelterId: z.string().uuid().nullable().default(null),
});
export const statusBody = z.object({ status: z.enum(["active", "suspended", "deactivated"]), reason: z.string().max(500).default("") });
export const sensitiveBody = z.object({ allowed: z.boolean() });
