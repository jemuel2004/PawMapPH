import { sql, type Db } from "@/config/database";

import { DEFAULT_SETTINGS, type Settings } from "@pawmap/shared/settings";

export { DEFAULT_SETTINGS };
export type { SettingKey, Settings } from "@pawmap/shared/settings";

let cache: { at: number; value: Settings } | null = null;

export async function getSettings(db: Db = sql): Promise<Settings> {
  if (cache && Date.now() - cache.at < 15_000) return cache.value;
  const rows = await db<{ key: string; value: unknown }[]>`SELECT key, value FROM system_settings`;
  const value = { ...DEFAULT_SETTINGS } as Record<string, unknown>;
  for (const r of rows) if (r.key in DEFAULT_SETTINGS) value[r.key] = r.value;
  cache = { at: Date.now(), value: value as Settings };
  return cache.value;
}

export async function saveSettings(changes: Partial<Settings>, userId: string | null, db: Db = sql) {
  for (const [key, value] of Object.entries(changes)) {
    await db`
      INSERT INTO system_settings (key, value, updated_by, updated_at)
      VALUES (${key}, ${db.json(value as never)}, ${userId}, now())
      ON CONFLICT (key) DO UPDATE SET value = EXCLUDED.value, updated_by = EXCLUDED.updated_by, updated_at = now()`;
  }
  cache = null;
}
