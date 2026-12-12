import { z } from "zod";
import { enumOf, optionalText, requiredText } from "@pawmap/shared/validation";

/** Kinds of account whose permissions can be changed. Administrators always hold everything. */
const BASE_ROLES = { staff: "Staff", client: "Client", rescuer: "Rescuer", shelter_manager: "Shelter manager" } as const;

export const roleSchema = z.object({
  baseRole: enumOf(BASE_ROLES, "a kind of account"),
  name: requiredText("Name", 60, 2),
  description: optionalText(300),
  permissions: z.array(z.string().max(60)).max(200, "Too many permissions").default([]),
  /** When the role was last changed, as the editor loaded it. Missing for a new role. */
  version: z.string().max(40).optional(),
});
