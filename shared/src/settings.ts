/** Who enters an emailed code after their password. Anyone else can still choose it on their profile. */
export const TWO_FACTOR_POLICIES = {
  optional: "Each person decides",
  staff: "Required for administrators and staff",
  everyone: "Required for everyone",
} as const;
export type TwoFactorPolicy = keyof typeof TWO_FACTOR_POLICIES;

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
  /** Wrong sign-in tries before a pause, and how many minutes the pause lasts. */
  "security.login_max_attempts": 5,
  "security.login_cooldown_minutes": 15,
  "security.two_factor": "optional" as TwoFactorPolicy,
  /** Email people when their account signs in. */
  "security.login_alerts": true,
  /**
   * The Gmail account that sends email, set on the Email settings page. SMTP_HOST in the environment
   * takes precedence. Its app password is kept apart (key mail.password) and never sent to a browser.
   */
  "mail.gmail": "",
};

export type Settings = typeof DEFAULT_SETTINGS;
export type SettingKey = keyof Settings;

/** The settings anyone may read (GET /api/settings/public). */
export type PublicSettings = { siteName: string; contactEmail: string; hotline: string; registrationOpen: boolean; logoUrl: string | null };
