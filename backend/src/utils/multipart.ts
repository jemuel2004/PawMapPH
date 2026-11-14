import type { Readable } from "node:stream";
import busboy from "busboy";
import type { Request } from "express";
import { badRequest } from "@/utils/http-error";

export type UploadedFile<T> = { filename: string; mimeType: string; result: T; truncated: boolean };

/**
 * Reads a multipart/form-data request with at most one file. The file is
 * handed to `handleFile` as a stream while it arrives (so large imports go
 * straight to storage); `truncated` tells whether it hit `maxFileBytes`.
 */
export function readMultipart<T>(
  req: Request,
  opts: { maxFileBytes: number; handleFile: (stream: Readable, info: { filename: string; mimeType: string }) => Promise<T> },
): Promise<{ fields: Record<string, string>; file: UploadedFile<T> | null }> {
  return new Promise((resolve, reject) => {
    let parser: busboy.Busboy;
    try {
      parser = busboy({ headers: req.headers, limits: { files: 1, fileSize: opts.maxFileBytes, fields: 30, fieldSize: 200_000 } });
    } catch {
      reject(badRequest("Expected a file upload (multipart/form-data)."));
      return;
    }
    const fields: Record<string, string> = {};
    let pending: Promise<UploadedFile<T>> | null = null;

    parser.on("field", (name, value) => {
      fields[name] = value;
    });
    parser.on("file", (_field, stream, info) => {
      if (pending) {
        stream.resume();
        return;
      }
      let truncated = false;
      stream.on("limit", () => {
        truncated = true;
      });
      const meta = { filename: info.filename ?? "upload", mimeType: info.mimeType };
      const handled = opts.handleFile(stream, meta).then((result): UploadedFile<T> => ({ ...meta, result, truncated }));
      handled.catch(() => {});
      pending = handled;
    });
    parser.on("error", () => reject(badRequest("The upload was interrupted. Please try again.")));
    parser.on("close", () => {
      if (!pending) return resolve({ fields, file: null });
      pending.then((file) => resolve({ fields, file }), reject);
    });
    req.pipe(parser);
  });
}

/** Collects a stream into memory (for small files such as photos). */
export async function toBuffer(stream: Readable): Promise<Buffer> {
  const chunks: Buffer[] = [];
  for await (const chunk of stream) chunks.push(chunk as Buffer);
  return Buffer.concat(chunks);
}
