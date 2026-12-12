import { z } from "zod";
import { latitude, longitude, optionalDate, optionalInt, optionalText } from "@pawmap/shared/validation";

/** Record ids are bigints, kept as strings. */
export const recordIdText = z.string().regex(/^\d{1,18}$/, "Invalid record");

export const recordSchema = z.object({
  speciesId: z.preprocess((v) => (v === "" ? undefined : v), z.coerce.number().int().positive().optional()),
  scientificName: optionalText(200),
  commonName: optionalText(200),
  categoryId: z.preprocess((v) => (v === "" ? undefined : v), z.coerce.number().int().positive().optional()),
  observedOn: optionalDate("Date observed"),
  latitude,
  longitude,
  locality: optionalText(500),
  individualCount: optionalInt("Count", 0, 100000),
  basisOfRecord: optionalText(40),
  recordedBy: optionalText(200),
  notes: optionalText(2000),
});

export const moveBody = z.object({ lat: z.number().finite(), lng: z.number().finite() });
