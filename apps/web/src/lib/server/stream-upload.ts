import { createHash } from "node:crypto";
import { createWriteStream } from "node:fs";
import { mkdtemp, rm } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { Readable, Transform } from "node:stream";
import { pipeline } from "node:stream/promises";

export class UploadSizeError extends Error {}

/** Spool with backpressure; reject oversized/chunked uploads before allocating their full size. */
export async function receiveUpload(body: ReadableStream<Uint8Array> | null, maxBytes: number) {
  if (!body) throw new UploadSizeError("Upload is empty");
  const directory = await mkdtemp(join(tmpdir(), "mokusocial-upload-"));
  const filePath = join(directory, "artifact");
  const cleanup = () => rm(directory, { recursive: true, force: true });
  let size = 0;
  let signature = Buffer.alloc(0);
  const hash = createHash("sha256");
  const inspect = new Transform({
    transform(chunk: Buffer, _encoding, done) {
      size += chunk.length;
      if (size > maxBytes) return done(new UploadSizeError("Upload exceeds its size limit"));
      hash.update(chunk);
      if (signature.length < 16) signature = Buffer.concat([signature, chunk.subarray(0, 16 - signature.length)]);
      done(null, chunk);
    },
  });
  try {
    await pipeline(Readable.fromWeb(body as any), inspect, createWriteStream(filePath));
    if (!size) throw new UploadSizeError("Upload is empty");
    return { filePath, size, signature, sha256: hash.digest("hex"), cleanup };
  } catch (error) {
    await cleanup();
    throw error;
  }
}
