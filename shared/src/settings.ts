/** System settings and their defaults (stored overrides live in system_settings). */
export const DEFAULT_SETTINGS = {
  "site.name": "PawMap PH",
  "site.contact_email": "support@pawmap.ph",
  "site.hotline": "",
  /** Attachment id of an uploaded round logo; empty uses the built-in PawMap mark. */
  "site.logo": "",
  "registration.open": true,
  "rescue.auto_approve": false,
  "lostfound.require_review": true,
  /** Public map shows sensitive species snapped to a grid of this size. */
  "privacy.sensitive_grid_km": 10,
  /** Public map rounds rescue and lost-and-found pins to roughly this precision. */
  "privacy.public_location_precision_m": 250,
  "duplicates.observation_radius_m": 50,
  "duplicates.observation_days": 1,
  "duplicates.rescue_radius_m": 300,
  "duplicates.rescue_hours": 48,
  "imports.max_file_mb": 200,
  /** The worker writes a backup every day when this is on. */
  "backups.daily": true,
  "backups.keep": 14,
};

export type Settings = typeof DEFAULT_SETTINGS;
export type SettingKey = keyof Settings;

/** The settings anyone may read (GET /api/settings/public). */
export type PublicSettings = { siteName: string; contactEmail: string; hotline: string; registrationOpen: boolean; logoUrl: string | null };
