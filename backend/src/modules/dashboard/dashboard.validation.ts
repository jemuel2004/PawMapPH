import { z } from "zod";

export const shellQuery = z.object({ area: z.enum(["site", "admin", "rescuer", "shelter"]).default("site") });
