import { z } from "zod";
import { TRAVEL_MODES } from "@/lib/map-services";

/** "lng,lat" pairs, limited to around the Philippines. */
const point = z
  .string()
  .regex(/^-?\d+(\.\d+)?,-?\d+(\.\d+)?$/)
  .transform((s) => s.split(",").map(Number) as [number, number])
  .refine(([lng, lat]) => lng >= 110 && lng <= 135 && lat >= 0 && lat <= 25, "Outside the Philippines");

export const routeQuery = z.object({
  from: point,
  to: point,
  mode: z.enum(TRAVEL_MODES).default("driving"),
});
