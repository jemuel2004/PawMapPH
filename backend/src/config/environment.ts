import { z } from "zod";

/** Docker Compose passes unset variables as empty text; treat those as not set. */
const unset = (v: unknown) => (typeof v === "string" && v.trim() === "" ? undefined : v);

/** API and worker settings from the environment, checked once at startup. */
const schema = z.object({
  NODE_ENV: z.enum(["development", "production", "test"]).default("development"),
  HOST: z.string().default("0.0.0.0"),
  PORT: z.coerce.number().int().positive().default(4000),
  DATABASE_URL: z.string({ error: "DATABASE_URL is required. Run `npm run db:setup -w backend` or set it in backend/.env.local." }).min(1),
  /** Public address of the web app; https makes session cookies Secure. */
  APP_URL: z.string().default("http://localhost:3000"),
  /** Browser origins allowed to call the API directly (comma-separated). */
  CORS_ORIGINS: z.string().optional(),
  /** Which proxies to trust for X-Forwarded-For (Express "trust proxy" value). */
  TRUST_PROXY: z.string().default("loopback, linklocal, uniquelocal"),
  /** Mail server for sign-in codes and alerts. Without one, development saves messages as files and production sends none. */
  SMTP_HOST: z.preprocess(unset, z.string().optional()),
  SMTP_PORT: z.preprocess(unset, z.coerce.number().int().positive().default(587)),
  /** "true" encrypts from the first byte (port 465, the default there). Other ports switch to TLS after connecting. */
  SMTP_SECURE: z.preprocess(unset, z.enum(["true", "false"]).optional()),
  SMTP_USER: z.preprocess(unset, z.string().optional()),
  SMTP_PASS: z.preprocess(unset, z.string().optional()),
  /** Sender, e.g. "PawMap PH <no-reply@pawmap.example.ph>". */
  MAIL_FROM: z.preprocess(unset, z.string().optional()),
  /**
   * Whether the website (APP_URL) talks to the mail server for the API: "auto" does on Render, whose
   * free plan blocks the mail ports 25, 465 and 587 (lib/email/relay.ts). "on" and "off" decide outright.
   */
  MAIL_RELAY: z.preprocess(unset, z.enum(["auto", "on", "off"]).default("auto")),
  /** Set to "true" by Render on its servers. */
  RENDER: z.preprocess(unset, z.string().optional()),
  /** Proxy whose visitor-location headers can be trusted. Sign-in alerts leave the place out without one. */
  LOCATION_HEADERS: z.preprocess(unset, z.enum(["cloudflare", "vercel"]).optional()),
});

export const env = schema.parse(process.env);

export const corsOrigins = (env.CORS_ORIGINS ?? "")
  .split(",")
  .map((o) => o.trim())
  .filter(Boolean);
