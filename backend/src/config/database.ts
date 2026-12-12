import path from "node:path";
import postgres from "postgres";

declare global {
  var __pawmapSql: postgres.Sql | undefined;
}

/** What the database shows beside our connections: pawmap-server (the API), pawmap-worker or the script being run. */
const PROCESS = `pawmap-${path.parse(process.argv[1] ?? "").name}`;
/** The API gives up on a statement after this long, so a stuck one can't keep a connection from everyone else. */
const API_STATEMENT_TIMEOUT_MS = 30_000;

/**
 * Hosted databases such as Neon hand out connection strings with `channel_binding=require`, an option for
 * libpq. postgres.js would send it to the server as a setting, which the server refuses ("unrecognized
 * configuration parameter"), so it is left out. The connection is still encrypted through `sslmode`.
 */
export function withoutChannelBinding(url: string) {
  return url.replace(/([?&])channel_binding=[^&]*&?/, (match, separator: string) => (match.endsWith("&") ? separator : ""));
}

function createClient() {
  const url = process.env.DATABASE_URL;
  if (!url) {
    throw new Error(
      "DATABASE_URL is not set. Run `npm run db:setup -w backend` for a local database or add it to backend/.env.local.",
    );
  }
  return postgres(withoutChannelBinding(url), {
    max: Number(process.env.DATABASE_POOL_MAX ?? 10),
    idle_timeout: 30,
    connect_timeout: 10,
    onnotice: () => {},
    transform: { undefined: null },
    connection: { application_name: PROCESS, ...(PROCESS === "pawmap-server" && { statement_timeout: API_STATEMENT_TIMEOUT_MS }) },
  });
}

/** Shared connection pool. Cached on globalThis so dev hot reloads reuse it. */
export const sql: postgres.Sql = globalThis.__pawmapSql ?? createClient();
if (process.env.NODE_ENV !== "production") globalThis.__pawmapSql = sql;

/**
 * Inside a transaction: makes requests with the same key wait for each other until this one
 * ends. Used before "is there one already?" checks, so a double tap can't get past them.
 */
export async function takeTurns(tx: postgres.TransactionSql, key: string) {
  await tx`SELECT pg_advisory_xact_lock(hashtextextended(${key}, 0))`;
}

export type Tx = postgres.TransactionSql;
export type Db = postgres.Sql | postgres.TransactionSql;
