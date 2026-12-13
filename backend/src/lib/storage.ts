import fs from "node:fs";
import fsp from "node:fs/promises";
import path from "node:path";
import { Readable } from "node:stream";
import { pipeline } from "node:stream/promises";
import { sql } from "@/config/database";

/**
 * Object storage for photos, import files and email previews.
 * Objects are addressed by key (e.g. "uploads/2026/10/<id>.webp"), so where they are kept can change
 * without touching callers.
 *
 * Images (photos, profile photos and the logo) are kept in the database (stored_files), so they last on
 * hosts that erase their disk whenever they restart, such as Render's free plan, and backups hold them.
 * Images saved on disk before that are still read from there. Import files and email previews stay on
 * disk: set STORAGE_DIR to move that store.
 */
const ROOT = path.resolve(process.env.STORAGE_DIR ?? path.join(process.cwd(), "storage"));
const IN_DATABASE = /^(uploads|avatars|branding)\//;

function resolveKey(key: string) {
  const full = path.resolve(ROOT, key);
  if (!full.startsWith(ROOT + path.sep)) throw new Error("Invalid storage key");
  return full;
}

export const storage = {
  root: ROOT,

  async put(key: string, data: Buffer | Uint8Array | string) {
    if (IN_DATABASE.test(key)) {
      const bytes = typeof data === "string" ? Buffer.from(data) : data;
      await sql`INSERT INTO stored_files (key, data) VALUES (${key}, ${bytes}) ON CONFLICT (key) DO UPDATE SET data = excluded.data`;
      return;
    }
    const file = resolveKey(key);
    await fsp.mkdir(path.dirname(file), { recursive: true });
    await fsp.writeFile(file, data);
  },

  /** Writes a large file (an import) to disk as it arrives. */
  async putStream(key: string, stream: ReadableStream<Uint8Array> | Readable) {
    const file = resolveKey(key);
    await fsp.mkdir(path.dirname(file), { recursive: true });
    const source = stream instanceof Readable ? stream : Readable.fromWeb(stream as never);
    await pipeline(source, fs.createWriteStream(file));
    return (await fsp.stat(file)).size;
  },

  async get(key: string) {
    if (IN_DATABASE.test(key)) {
      const [row] = await sql<{ data: Buffer }[]>`SELECT data FROM stored_files WHERE key = ${key}`;
      if (row) return row.data;
    }
    return fsp.readFile(resolveKey(key));
  },

  /** Reads a large file (an import) from disk without loading it whole. */
  createReadStream(key: string) {
    return fs.createReadStream(resolveKey(key));
  },

  async size(key: string) {
    if (IN_DATABASE.test(key)) {
      const [row] = await sql<{ size: number }[]>`SELECT octet_length(data) AS size FROM stored_files WHERE key = ${key}`;
      if (row) return row.size;
    }
    try {
      return (await fsp.stat(resolveKey(key))).size;
    } catch {
      return null;
    }
  },

  async exists(key: string) {
    return (await this.size(key)) !== null;
  },

  async delete(key: string) {
    if (IN_DATABASE.test(key)) await sql`DELETE FROM stored_files WHERE key = ${key}`;
    await fsp.rm(resolveKey(key), { force: true });
  },

  /** Local path for streaming large files (imports) in the worker. */
  localPath(key: string) {
    return resolveKey(key);
  },
};

export function datedKey(prefix: string, id: string, ext: string) {
  const now = new Date();
  const month = String(now.getUTCMonth() + 1).padStart(2, "0");
  return `${prefix}/${now.getUTCFullYear()}/${month}/${id}.${ext}`;
}
