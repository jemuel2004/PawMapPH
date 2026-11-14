import { z } from "zod";

export const dateTime = z.preprocess((v) => (v === "" ? undefined : v), z.string().refine((v) => !Number.isNaN(Date.parse(v)), "Enter a valid date and time").optional());

export const toggleEventBody = z.object({ enabled: z.boolean() });

export const markReadBody = z.object({
  ids: z.array(z.coerce.number().int().positive()).max(200).optional(),
  all: z.boolean().optional(),
});
