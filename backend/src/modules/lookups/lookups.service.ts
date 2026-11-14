import { sql } from "@/config/database";

type Option = { id: number; name: string };

/** Animal categories for pickers; inactive ones only when asked (admin edit forms keep old values selectable). */
export async function categories(includeInactive: boolean) {
  return includeInactive
    ? sql<Option[]>`SELECT id, name FROM animal_categories ORDER BY sort_order`
    : sql<Option[]>`SELECT id, name FROM animal_categories WHERE is_active ORDER BY sort_order`;
}

/** Shelters a shelter-manager account can be attached to. */
export async function shelterOptions() {
  return sql<{ id: string; name: string }[]>`
    SELECT id, name FROM shelters WHERE verification_status IN ('verified', 'pending') ORDER BY name`;
}
