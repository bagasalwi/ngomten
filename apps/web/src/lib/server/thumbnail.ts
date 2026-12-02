import { spawnTool, toolPath } from "@mokusocial/shared/src/platform";
import { createWriteStream } from "node:fs";
import fs from "node:fs/promises";
import os from "node:os";
import path from "node:path";
import { pipeline } from "node:stream/promises";
import { getStorageProvider, LocalStorageProvider, StoragePath, type StorageProvider } from "@mokusocial/storage";

/** List thumbnails: 320 px wide JPEG, cached next to the content's other thumbnails. */
export const THUMBNAIL_WIDTH = 320;

export function thumbnailKey(asset: { id: string; contentId: string }): string {
  return StoragePath.thumbnail(asset.contentId, `${asset.id}-w${THUMBNAIL_WIDTH}.jpg`);
}

/** ffmpeg args: a frame at `seconds` for video (fast seek before -i), the image itself otherwise. */
export function thumbnailArgs(input: string, output: string, kind: "video" | "image", seconds = 1): string[] {
  const scale = `scale='min(${THUMBNAIL_WIDTH},iw)':-2`;
  return [
    "-y", "-hide_banner", "-loglevel", "error", "-threads", "1",
    ...(kind === "video" ? ["-ss", String(seconds)] : []),
    "-i", input, "-frames:v", "1", "-vf", scale, "-q:v", "5", output,
  ];
}

function run(args: string[]): Promise<void> {
  return new Promise((resolve, reject) => {
    const child = spawnTool(toolPath("ffmpeg"), args, { stdio: ["ignore", "ignore", "pipe"] });
    let stderr = "";
    child.stderr!.on("data", (chunk) => { stderr = (stderr + chunk).slice(-1000); });
    child.on("error", reject);
    child.on("close", (code) => (code === 0 ? resolve() : reject(new Error(`ffmpeg exited ${code}: ${stderr.trim()}`))));
  });
}

// At most two ffmpeg processes for thumbnails at once; a fresh list page asks for up to 24.
let active = 0;
const waiting: Array<() => void> = [];
async function limited<T>(task: () => Promise<T>): Promise<T> {
  if (active >= 2) await new Promise<void>((resolve) => waiting.push(resolve));
  active++;
  try { return await task(); } finally { active--; waiting.shift()?.(); }
}

// Concurrent requests for the same thumbnail share one generation.
const inflight = new Map<string, Promise<Buffer>>();

/** The cached thumbnail, generated on first request. Throws when the source cannot be read. */
export async function getThumbnail(
  asset: { id: string; contentId: string; storageKey: string; type: string },
  storage: StorageProvider = getStorageProvider(),
  /** Where the thumbnail is cached; Pustaka files keep theirs outside the content folders. */
  key: string = thumbnailKey(asset),
): Promise<Buffer> {
  if (await storage.exists(key)) return storage.get(key);
  const pending = inflight.get(key);
  if (pending) return pending;
  const job = limited(async () => {
    const dir = await fs.mkdtemp(path.join(os.tmpdir(), "mokusocial-thumb-"));
    try {
      let input: string;
      if (storage instanceof LocalStorageProvider) input = storage.getAbsoluteFilePath(asset.storageKey);
      else {
        input = path.join(dir, path.basename(asset.storageKey) || "source");
        await pipeline((await storage.getStream(asset.storageKey)).body as any, createWriteStream(input));
      }
      const output = path.join(dir, "thumb.jpg");
      const kind = asset.type === "video" ? "video" : "image";
      const made = () => fs.stat(output).then((stat) => stat.size > 0, () => false);
      if (kind === "image") await run(thumbnailArgs(input, output, kind));
      else {
        // Seeking past the end of a clip shorter than a second exits 0 without a file: use the first frame.
        await run(thumbnailArgs(input, output, kind, 1)).catch(() => {});
        if (!(await made())) await run(thumbnailArgs(input, output, kind, 0));
      }
      const buffer = await fs.readFile(output);
      if (!buffer.length) throw new Error("empty thumbnail");
      await storage.put(key, buffer, "image/jpeg");
      return buffer;
    } finally {
      await fs.rm(dir, { recursive: true, force: true }).catch(() => {});
    }
  }).finally(() => inflight.delete(key));
  inflight.set(key, job);
  return job;
}
