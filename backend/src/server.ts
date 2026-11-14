/**
 * PawMap PH API server.
 *
 *   npm run dev -w backend     (watch mode)
 *   npm run start -w backend   (after npm run build -w backend)
 */
import { env } from "@/config/environment";
import { sql } from "@/config/database";
import { createApp } from "./app";

const server = createApp().listen(env.PORT, env.HOST, () => {
  console.log(`[api] listening on http://${env.HOST === "0.0.0.0" ? "localhost" : env.HOST}:${env.PORT}`);
});

async function shutdown(signal: string) {
  console.log(`[api] ${signal} received, shutting down`);
  server.close();
  // Open notification streams would keep close() waiting.
  setTimeout(() => server.closeAllConnections(), 3000).unref();
  await sql.end({ timeout: 5 }).catch(() => {});
  process.exit(0);
}

for (const signal of ["SIGINT", "SIGTERM"] as const) process.on(signal, () => void shutdown(signal));
