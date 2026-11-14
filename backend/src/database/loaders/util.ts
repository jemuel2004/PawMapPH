import fs from "node:fs";
import path from "node:path";

export const DATA_DIR = path.join(process.cwd(), "data");
export const CACHE_DIR = path.join(DATA_DIR, "cache");
export const RAW_DIR = path.join(DATA_DIR, "raw");

export const USER_AGENT =
  "PawMapPH/1.0 (capstone research project; animal rescue GIS for the Philippines)";

export function ensureDir(dir: string) {
  fs.mkdirSync(dir, { recursive: true });
  return dir;
}

export const sleep = (ms: number) => new Promise((r) => setTimeout(r, ms));

/** fetch with retries and exponential backoff; returns null on 404. */
export async function fetchWithRetry(
  url: string,
  init: RequestInit = {},
  attempts = 5,
): Promise<Response | null> {
  let lastError: unknown;
  for (let i = 0; i < attempts; i++) {
    try {
      const res = await fetch(url, {
        ...init,
        headers: { "User-Agent": USER_AGENT, ...(init.headers ?? {}) },
        signal: AbortSignal.timeout(120_000),
      });
      if (res.status === 404) return null;
      if (res.status === 429 || res.status >= 500) throw new Error(`HTTP ${res.status}`);
      if (!res.ok) throw new Error(`HTTP ${res.status} for ${url}`);
      return res;
    } catch (err) {
      lastError = err;
      await sleep(1000 * 2 ** i);
    }
  }
  throw new Error(`Failed after ${attempts} attempts: ${url} (${String(lastError)})`);
}

/**
 * Fetches and parses JSON, retrying when either the request or the body read
 * fails (the abort timeout also covers reading the body). Returns null on 404.
 */
export async function fetchJson<T>(url: string, init: RequestInit = {}, attempts = 5): Promise<T | null> {
  let lastError: unknown;
  for (let i = 0; i < attempts; i++) {
    try {
      const res = await fetchWithRetry(url, init, 3);
      if (!res) return null;
      return JSON.parse(await res.text()) as T;
    } catch (err) {
      lastError = err;
      await sleep(2000 * 2 ** i);
    }
  }
  throw new Error(`Failed to read ${url}: ${String(lastError)}`);
}

/** Downloads JSON once and keeps it under data/cache so re-runs are offline. */
export async function cachedJson<T>(url: string, cacheFile: string): Promise<T | null> {
  if (fs.existsSync(cacheFile)) return JSON.parse(fs.readFileSync(cacheFile, "utf8")) as T;
  const data = await fetchJson<T>(url);
  if (data === null) return null;
  ensureDir(path.dirname(cacheFile));
  fs.writeFileSync(cacheFile, JSON.stringify(data));
  return data;
}

/** Runs fn over items with at most `limit` in flight. */
export async function mapLimit<T, R>(
  items: T[],
  limit: number,
  fn: (item: T, index: number) => Promise<R>,
): Promise<R[]> {
  const results: R[] = new Array(items.length);
  let next = 0;
  const workers = Array.from({ length: Math.min(limit, items.length) }, async () => {
    while (next < items.length) {
      const i = next++;
      results[i] = await fn(items[i], i);
    }
  });
  await Promise.all(workers);
  return results;
}

export function chunk<T>(items: T[], size: number): T[][] {
  const out: T[][] = [];
  for (let i = 0; i < items.length; i += size) out.push(items.slice(i, i + size));
  return out;
}
