import fs from "node:fs";
import fsp from "node:fs/promises";
import path from "node:path";
import { Readable } from "node:stream";
import { pipeline } from "node:stream/promises";

/**
 * Object storage for photos, documents, import files and exports.
 * Objects are addressed by key (e.g. "uploads/2026/10/<id>.webp"), so the
 * local-disk driver can be swapped for S3-compatible storage without touching
 * callers. Set STORAGE_DIR to move the local store.
 */
const ROOT = path.resolve(process.env.STORAGE_DIR ?? path.join(process.cwd(), "storage"));

function resolveKey(key: string) {
  const full = path.resolve(ROOT, key);
  if (!full.startsWith(ROOT + path.sep)) throw new Error("Invalid storage key");
  return full;
}

export const storage = {
  root: ROOT,

  async put(key: string, data: Buffer | Uint8Array | string) {
    const file = resolveKey(key);
    await fsp.mkdir(path.dirname(file), { recursive: true });
    await fsp.writeFile(file, data);
  },

  async putStream(key: string, stream: ReadableStream<Uint8Array> | Readable) {
    const file = resolveKey(key);
    await fsp.mkdir(path.dirname(file), { recursive: true });
    const source = stream instanceof Readable ? stream : Readable.fromWeb(stream as never);
    await pipeline(source, fs.createWriteStream(file));
    return (await fsp.stat(file)).size;
  },

  async get(key: string) {
    return fsp.readFile(resolveKey(key));
  },

  createReadStream(key: string) {
    return fs.createReadStream(resolveKey(key));
  },

  async size(key: string) {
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
    await fsp.rm(resolveKey(key), { force: true });
  },

  /** Local path for streaming large files in the worker. */
  localPath(key: string) {
    return resolveKey(key);
  },
};

export function datedKey(prefix: string, id: string, ext: string) {
  const now = new Date();
  const month = String(now.getUTCMonth() + 1).padStart(2, "0");
  return `${prefix}/${now.getUTCFullYear()}/${month}/${id}.${ext}`;
}
