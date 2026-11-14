import { z } from "zod";
import { HOME_OWNERSHIP_LABELS, HOME_TYPE_LABELS } from "@pawmap/shared/constants";
import { checkbox, enumOf, intField, optionalInt, optionalText, phoneNumber, requiredText } from "@pawmap/shared/validation";

export const applicationSchema = z.object({
  listingId: z.coerce.number().int().positive(),
  phone: phoneNumber("Mobile number"),
  address: requiredText("Home address", 300, 5),
  cityCode: optionalText(10),
  homeType: enumOf(HOME_TYPE_LABELS, "your type of home"),
  homeOwnership: enumOf(HOME_OWNERSHIP_LABELS, "whether you own or rent"),
  hasYard: checkbox,
  householdSize: intField("Household size", 1, 30),
  hasChildren: checkbox,
  otherPets: optionalText(300),
  petExperience: optionalText(1000),
  hoursAlone: optionalInt("Hours alone", 0, 24),
  reason: requiredText("Why you want to adopt", 2000, 20),
  agree: z.literal("on", { error: "Please confirm the statement to continue" }),
});

/** Body of POST /admin/adoption/listings/:id/status */
export const listingStatusBody = z.object({ status: z.enum(["published", "paused", "closed"]), reason: z.string().max(500).default("") });
