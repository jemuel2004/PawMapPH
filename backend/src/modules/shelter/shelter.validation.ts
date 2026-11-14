import { z } from "zod";
import { AGE_GROUP_LABELS, CONDITION_LABELS, INTAKE_TYPE_LABELS, SEX_LABELS, SHELTER_ANIMAL_TYPES, SIZE_LABELS } from "@pawmap/shared/constants";
import { checkbox, enumOf, idList, optionalDate, optionalEnum, optionalNumber, optionalPhone, optionalText, pastDate, requiredText } from "@pawmap/shared/validation";

export const triState = z.preprocess((v) => (v === "yes" ? true : v === "no" ? false : null), z.boolean().nullable());

export const animalSchema = z.object({
  id: z.preprocess((v) => (v === "" ? undefined : v), z.coerce.number().int().positive().optional()),
  name: requiredText("Name", 60, 1),
  code: optionalText(40),
  animalType: enumOf(SHELTER_ANIMAL_TYPES, "the type of animal"),
  breed: optionalText(80),
  sex: enumOf(SEX_LABELS, "the sex"),
  ageGroup: enumOf(AGE_GROUP_LABELS, "an age group"),
  estimatedBirth: optionalDate("Birth date"),
  size: optionalEnum(SIZE_LABELS),
  color: optionalText(60),
  weightKg: optionalNumber("Weight", 0.01, 200),
  intakeDate: pastDate("Intake date"),
  intakeType: enumOf(INTAKE_TYPE_LABELS, "how the animal came in"),
  intakeNotes: optionalText(1000),
  rescueRef: optionalText(20),
  condition: enumOf(CONDITION_LABELS, "the animal's condition"),
  medicalNotes: optionalText(2000),
  vaccinated: checkbox,
  neutered: checkbox,
  dewormed: checkbox,
  microchipId: optionalText(40),
  temperament: optionalText(500),
  goodWithKids: triState,
  goodWithDogs: triState,
  goodWithCats: triState,
  photoIds: idList,
});

export const listingSchema = z.object({
  id: z.preprocess((v) => (v === "" ? undefined : v), z.coerce.number().int().positive().optional()),
  animalId: z.coerce.number({ error: "Choose an animal" }).int().positive("Choose an animal"),
  headline: requiredText("Headline", 100, 5),
  story: requiredText("Story", 3000, 40),
  adoptionFee: optionalNumber("Adoption fee", 0, 100000),
  requirements: optionalText(1000),
  publish: checkbox,
});

export const adoptionSchema = z.object({
  applicationId: z.preprocess((v) => (v === "" ? undefined : v), z.coerce.number().int().positive().optional()),
  animalId: z.preprocess((v) => (v === "" ? undefined : v), z.coerce.number().int().positive().optional()),
  adopterName: optionalText(120),
  adopterPhone: optionalPhone("Adopter's phone"),
  adoptedOn: pastDate("Adoption date"),
  feePaid: optionalNumber("Fee paid", 0, 100000),
  notes: optionalText(1000),
});

export const listingStatusBody = z.object({ status: z.enum(["published", "paused", "closed"]) });
