import { sql, type Tx } from "@/config/database";
import { requestIp } from "@/lib/request";
import { getSettings } from "@/lib/settings";

/**
 * The sign-in cooldown. Wrong tries are counted in the database, so refreshing the
 * page, clearing cookies or opening another browser doesn't start the count again.
 *
 * Three counts run side by side:
 * - the account on one network: the limit people meet (Settings → Security);
 * - the account from anywhere: slows down guessing spread over many networks;
 * - one network over all accounts: slows down trying one password on many accounts.
 *
 * The two wider limits don't hold back a network where the account signed in
 * successfully before, so strangers can't lock someone out of their own account.
 * Trying again during a cooldown never makes it longer, and nothing locks for good.
 */

/** Tries an account gets over all networks together, as a multiple of the limit per network. */
const ACCOUNT_FACTOR = 4;
/** Failures one network may collect over all accounts (schools and offices share one address). */
const NETWORK_LIMIT = 25;
/** How long a successful sign-in makes a network familiar. */
const FAMILIAR = "60 days";

type Scope = "pair" | "account" | "ip";
type Keys = Record<Scope, string>;

export type Attempt =
  | { allowed: true; triesLeft: number; cooldown: number; networkCounted: boolean }
  | { allowed: false; seconds: number };

/** Keys for this request's counts. IPv6 networks count as a whole (/64), as one connection holds billions of addresses. */
async function keysFor(tx: Tx, address: string): Promise<{ keys: Keys; familiar: boolean }> {
  const email = address.toLowerCase();
  const ip = requestIp();
  const [row] = await tx<{ network: string | null; familiar: boolean }[]>`
    WITH me AS (
      SELECT CASE WHEN family(${ip}::inet) = 6 THEN network(set_masklen(${ip}::inet, 64))::inet ELSE ${ip}::inet END AS net)
    SELECT net::text AS network,
           EXISTS (SELECT 1 FROM login_attempts a
                    WHERE a.email = ${email} AND a.success AND a.ip <<= me.net AND a.created_at > now() - ${FAMILIAR}::interval) AS familiar
      FROM me`;
  const network = row.network ?? "unknown";
  return { keys: { pair: `${email}|${network}`, account: email, ip: network }, familiar: row.familiar };
}

/**
 * Counts one try. False when that count is in a cooldown, which a try must not extend.
 * An account's count starts over after a quiet spell as long as the cooldown; a network's
 * covers a fixed stretch of that length, so a busy one doesn't add up failures all day.
 */
async function count(tx: Tx, scope: Scope, key: string, max: number, cooldown: string) {
  const since = scope === "ip" ? tx`t.window_start` : tx`t.last_failure`;
  const restart = tx`(t.locked_until IS NOT NULL OR ${since} < now() - ${cooldown}::interval)`;
  const [row] = await tx<{ failures: number }[]>`
    INSERT INTO login_throttles AS t (scope, key, failures) VALUES (${scope}, ${key}, 1)
    ON CONFLICT (scope, key) DO UPDATE SET
      failures = CASE WHEN ${restart} THEN 1 ELSE t.failures + 1 END,
      window_start = CASE WHEN ${restart} THEN now() ELSE t.window_start END,
      last_failure = now(),
      locked_until = CASE WHEN NOT ${restart} AND t.failures + 1 >= ${max} THEN now() + ${cooldown}::interval END
    WHERE t.locked_until IS NULL OR t.locked_until <= now()
    RETURNING failures`;
  return row ? row.failures : false;
}

async function lockedFor(tx: Tx, keys: Keys, familiar: boolean) {
  const [row] = await tx<{ seconds: number }[]>`
    SELECT ceil(extract(epoch FROM max(locked_until) - now()))::int AS seconds FROM login_throttles
     WHERE locked_until > now()
       AND ((scope = 'pair' AND key = ${keys.pair})
            OR (NOT ${familiar}::boolean AND ((scope = 'account' AND key = ${keys.account}) OR (scope = 'ip' AND key = ${keys.ip}))))`;
  return row?.seconds ?? 0;
}

/**
 * Takes one try before the password is checked. Counting first means many requests
 * sent at once still get no more tries than one after the other. Call
 * attemptSucceeded() when the password was right.
 */
export async function takeAttempt(email: string): Promise<Attempt> {
  const settings = await getSettings();
  const limit = settings["security.login_max_attempts"];
  const minutes = settings["security.login_cooldown_minutes"];
  const cooldown = `${minutes} minutes`;
  return sql.begin(async (tx): Promise<Attempt> => {
    const { keys, familiar } = await keysFor(tx, email);
    const wait = await lockedFor(tx, keys, familiar);
    if (wait > 0) return { allowed: false, seconds: wait };

    const tries = await count(tx, "pair", keys.pair, limit, cooldown);
    const account = await count(tx, "account", keys.account, limit * ACCOUNT_FACTOR, cooldown);
    const network = await count(tx, "ip", keys.ip, Math.max(NETWORK_LIMIT, limit), cooldown);
    // Another request started a cooldown between the two steps above.
    if (tries === false || (!familiar && (account === false || network === false))) {
      return { allowed: false, seconds: Math.max(1, await lockedFor(tx, keys, familiar)) };
    }
    return { allowed: true, triesLeft: Math.max(0, limit - tries), cooldown: minutes * 60, networkCounted: network !== false };
  });
}

/** The password was right: the account's counts start over, and the network gets this try back. */
export async function attemptSucceeded(email: string, attempt: Extract<Attempt, { allowed: true }>) {
  await sql.begin(async (tx) => {
    const { keys } = await keysFor(tx, email);
    await tx`DELETE FROM login_throttles WHERE (scope = 'pair' AND key = ${keys.pair}) OR (scope = 'account' AND key = ${keys.account})`;
    if (attempt.networkCounted) {
      await tx`UPDATE login_throttles SET failures = greatest(failures - 1, 0), locked_until = NULL WHERE scope = 'ip' AND key = ${keys.ip}`;
    }
  });
}

/** Starts the cooldown right away, after too many wrong emailed codes. Returns its length in seconds. */
export async function startCooldown(email: string) {
  const settings = await getSettings();
  const minutes = settings["security.login_cooldown_minutes"];
  await sql.begin(async (tx) => {
    const { keys } = await keysFor(tx, email);
    await tx`
      INSERT INTO login_throttles (scope, key, failures, locked_until)
      VALUES ('pair', ${keys.pair}, ${settings["security.login_max_attempts"]}, now() + ${`${minutes} minutes`}::interval)
      ON CONFLICT (scope, key) DO UPDATE SET failures = EXCLUDED.failures, last_failure = now(), locked_until = EXCLUDED.locked_until`;
  });
  return minutes * 60;
}

/** Ends every cooldown of an account, e.g. after an administrator reset its password. */
export async function clearCooldowns(address: string) {
  const email = address.toLowerCase();
  await sql`DELETE FROM login_throttles WHERE (scope = 'account' AND key = ${email}) OR (scope = 'pair' AND starts_with(key, ${`${email}|`}))`;
}

/** Keeps the history of sign-ins: familiar networks come from it, and administrators can trace failures. */
export async function recordAttempt(email: string, success: boolean) {
  await sql`INSERT INTO login_attempts (email, ip, success) VALUES (${email}, ${requestIp()}, ${success})`;
}

/** Housekeeping for the worker. Failures are kept a week, successes as long as they make a network familiar. */
export async function pruneAttempts() {
  await sql`DELETE FROM login_attempts WHERE created_at < now() - CASE WHEN success THEN ${FAMILIAR}::interval ELSE interval '7 days' END`;
  await sql`DELETE FROM login_throttles WHERE last_failure < now() - interval '1 day' AND (locked_until IS NULL OR locked_until < now())`;
}
