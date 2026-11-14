import { z } from "zod";

/** API server settings from the environment, checked once at startup. */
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
});

export const env = schema.parse(process.env);

export const corsOrigins = (env.CORS_ORIGINS ?? "")
  .split(",")
  .map((o) => o.trim())
  .filter(Boolean);
