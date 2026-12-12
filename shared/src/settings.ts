/** Who enters an emailed code after their password. Anyone else can still choose it on their profile. */
export const TWO_FACTOR_POLICIES = {
  optional: "Each person decides",
  staff: "Required for administrators and staff",
  everyone: "Required for everyone",
} as const;
export type TwoFactorPolicy = keyof typeof TWO_FACTOR_POLICIES;

/** How the connection to the mail server is encrypted: upgraded after connecting, or from the first byte. */
export const MAIL_SECURITY = {
  starttls: "STARTTLS",
  tls: "SSL/TLS",
} as const;
export type MailSecurity = keyof typeof MAIL_SECURITY;

/**
 * Mail services the Email settings page can fill in. Ports 2525 and 2587 also work on hosts that
 * block the usual mail ports (25, 465 and 587), such as Render's free plan.
 */
export const MAIL_PROVIDERS = [
  { id: "gmail", name: "Gmail", host: "smtp.gmail.com", port: 587, security: "starttls", user: "", userLabel: "Gmail address", passwordLabel: "App password", help: "https://myaccount.google.com/apppasswords", note: "Needs 2-Step Verification and an app password. Some hosts block port 587." },
  { id: "brevo", name: "Brevo", host: "smtp-relay.brevo.com", port: 2525, security: "starttls", user: "", userLabel: "SMTP login", passwordLabel: "SMTP key", help: "https://app.brevo.com/settings/keys/smtp", note: "Use an SMTP key, not your account password." },
  { id: "sendgrid", name: "SendGrid", host: "smtp.sendgrid.net", port: 2525, security: "starttls", user: "apikey", userLabel: "User name", passwordLabel: "API key", help: "https://app.sendgrid.com/settings/api_keys", note: "The user name is always apikey." },
  { id: "resend", name: "Resend", host: "smtp.resend.com", port: 2587, security: "starttls", user: "resend", userLabel: "User name", passwordLabel: "API key", help: "https://resend.com/api-keys", note: "The user name is always resend." },
  { id: "mailgun", name: "Mailgun", host: "smtp.mailgun.org", port: 2525, security: "starttls", user: "", userLabel: "SMTP login", passwordLabel: "SMTP password", help: "https://app.mailgun.com/", note: "Use your sending domain's SMTP login." },
  { id: "custom", name: "Other server", host: "", port: 587, security: "starttls", user: "", userLabel: "User name", passwordLabel: "Password", help: null, note: "Any mail server that accepts SMTP." },
] as const satisfies readonly { id: string; name: string; host: string; port: number; security: MailSecurity; user: string; userLabel: string; passwordLabel: string; help: string | null; note: string }[];
export type MailProviderId = (typeof MAIL_PROVIDERS)[number]["id"];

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
  // The mail server set on the Email settings page. SMTP_HOST in the environment takes precedence;
  // the password is kept apart from these (key mail.password) and is never sent to a browser.
  "mail.provider": "" as MailProviderId | "",
  "mail.host": "",
  "mail.port": 587,
  "mail.security": "starttls" as MailSecurity,
  "mail.user": "",
  "mail.from": "",
};

export type Settings = typeof DEFAULT_SETTINGS;
export type SettingKey = keyof Settings;

/** The settings anyone may read (GET /api/settings/public). */
export type PublicSettings = { siteName: string; contactEmail: string; hotline: string; registrationOpen: boolean; logoUrl: string | null };
