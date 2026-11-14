import { z } from "zod";

export const closeBody = z.object({ outcome: z.enum(["reunited", "closed"]) });
