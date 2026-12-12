import { sql, type Db } from "@/config/database";

import { DEFAULT_SETTINGS, type Settings } from "@pawmap/shared/settings";

export { DEFAULT_SETTINGS };
export type { SettingKey, Settings } from "@pawmap/shared/settings";

/** The grid (in degrees) that places of sensitive species are snapped to for people who may not see them exactly. */
export const sensitiveGridDeg = (s: Settings) => Math.max(0.01, s["privacy.sensitive_grid_km"] / 111);

let cache: { at: number; value: Settings } | null = null;

export async function getSettings(db: Db = sql): Promise<Settings> {
  if (cache && Date.now() - cache.at < 15_000) return cache.value;
  const rows = await db<{ key: string; value: unknown }[]>`SELECT key, value FROM system_settings`;
  const value = { ...DEFAULT_SETTINGS } as Record<string, unknown>;
  for (const r of rows) if (r.key in DEFAULT_SETTINGS) value[r.key] = r.value;
  cache = { at: Date.now(), value: value as Settings };
  return cache.value;
}

/** Makes the next reader load the settings again. Needed after a transaction that saved some. */
export const forgetSettings = () => {
  cache = null;
};

/** Saves the given settings together: all of them or, if something goes wrong, none. */
export async function saveSettings(changes: Partial<Settings>, userId: string | null, db: Db = sql) {
  await db`
    INSERT INTO system_settings (key, value, updated_by, updated_at)
    SELECT key, value, ${userId}::uuid, now() FROM jsonb_each(${db.json(changes as never)}::jsonb)
    ON CONFLICT (key) DO UPDATE SET value = EXCLUDED.value, updated_by = EXCLUDED.updated_by, updated_at = now()`;
  forgetSettings();
}
