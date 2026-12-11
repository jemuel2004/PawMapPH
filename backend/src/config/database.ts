import postgres from "postgres";

declare global {
  var __pawmapSql: postgres.Sql | undefined;
}

function createClient() {
  const url = process.env.DATABASE_URL;
  if (!url) {
    throw new Error(
      "DATABASE_URL is not set. Run `npm run db:setup -w backend` for a local database or add it to backend/.env.local.",
    );
  }
  return postgres(url, {
    max: Number(process.env.DATABASE_POOL_MAX ?? 10),
    idle_timeout: 30,
    connect_timeout: 10,
    onnotice: () => {},
    transform: { undefined: null },
    connection: { application_name: process.env.PAWMAP_PROCESS ?? (/worker/.test(process.argv[1] ?? "") ? "pawmap-worker" : "pawmap-api") },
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
