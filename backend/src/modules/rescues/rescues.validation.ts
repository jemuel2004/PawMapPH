import { z } from "zod";
import { RESCUE_ANIMAL_TYPES, RESCUE_SITUATIONS, URGENCY_LABELS } from "@pawmap/shared/constants";
import { enumOf, idList, intField, latitude, longitude, optionalText, phoneNumber, requiredText } from "@pawmap/shared/validation";

export const reportSchema = z.object({
  animalType: enumOf(RESCUE_ANIMAL_TYPES, "the type of animal"),
  situation: enumOf(RESCUE_SITUATIONS, "what is happening"),
  urgency: enumOf(URGENCY_LABELS, "how urgent it is"),
  animalCount: intField("Number of animals", 1, 500),
  speciesId: z.preprocess((v) => (v === "" ? undefined : v), z.coerce.number().int().positive().optional()),
  description: requiredText("Description", 2000, 15),
  latitude,
  longitude,
  address: optionalText(300),
  landmark: optionalText(200),
  barangayCode: optionalText(10),
  contactName: requiredText("Contact name", 120, 2),
  contactPhone: phoneNumber("Contact number"),
  photoIds: idList,
});

export const cancelBody = z.object({ reason: z.string().max(500).default("") });
export const mergeBody = z.object({ originalId: z.number().int().positive() });
