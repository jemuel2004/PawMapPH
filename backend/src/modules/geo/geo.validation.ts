import { z } from "zod";

export const locateQuery = z.object({
  lat: z.coerce.number().finite(),
  lng: z.coerce.number().finite(),
});

export const areasQuery = z.object({
  level: z.enum(["regions", "provinces", "cities", "barangays"]),
  parent: z.string().regex(/^\d{10}$/).optional(),
});

export const boundsQuery = z.object({
  level: z.enum(["region", "province", "city", "barangay"]),
  code: z.string().regex(/^\d{10}$/),
});
