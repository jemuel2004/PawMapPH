import { z } from "zod";
import { SOURCE_TYPE_LABELS } from "@pawmap/shared/constants";
import { checkbox, enumOf, optionalText, optionalUrl, requiredText } from "@pawmap/shared/validation";

export const sourceSchema = z.object({
  id: z.preprocess((v) => (v === "" ? undefined : v), z.coerce.number().int().positive().optional()),
  name: requiredText("Name", 160, 3),
  sourceType: enumOf(SOURCE_TYPE_LABELS, "a source type"),
  publisher: optionalText(200),
  description: optionalText(2000),
  url: optionalUrl,
  license: optionalText(120),
  licenseUrl: optionalUrl,
  citation: optionalText(1000),
  recordUrlTemplate: optionalText(300),
  isActive: checkbox,
});

export const rerunBody = z.object({ dryRun: z.boolean().default(false) });

/** Body of POST /admin/jobs */
export const maintenanceJobBody = z.object({
  type: z.enum(["duplicate_scan", "refresh_stats", "enrich_species", "species_photos"]),
  entity: z.enum(["observation", "rescue_report"]).optional(),
});
