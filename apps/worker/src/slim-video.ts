/**
 * "Perkecil ke 720p" (Aset → Video sumber besar): an old source video is replaced by a lighter copy
 * (shorter side at most 720 px, H.264 CRF 24, AAC 128 kb/s, faststart). The asset row stays, so the
 * designs keep their video and can still be rendered again; its file, size and dimensions change.
 * Waits while a render of the content runs, and keeps the original when the copy would not be at
 * least 15% smaller. The result is recorded in metadata.slim.
 */
import { spawn } from "node:child_process";
import fs from "node:fs/promises";
import os from "node:os";
import path from "node:path";
import { createWriteStream } from "node:fs";
import { pipeline } from "node:stream/promises";
import { and, eq, inArray } from "drizzle-orm";
import { db, schema } from "@mokusocial/database";
import { getStorageProvider, LocalStorageProvider, type StorageProvider } from "@mokusocial/storage";
import { mediaProcessingService } from "@mokusocial/media-processing";

export const SLIM_SHORT_SIDE = 720;
/** The copy must save at least this share of the original, else the original stays. */
export const SLIM_MIN_SAVING = 0.15;

export type SlimState =
  | { status: "done"; at: string; from: { storageKey: string; size: number; width?: number | null; height?: number | null }; size: number }
  | { status: "skipped"; at: string; reason: string }
  | { status: "failed"; at: string; error: string };

/** ffmpeg arguments: the shorter side down to 720 px (never up), H.264 + AAC, ready to stream. */
export function slimVideoArgs(input: string, output: string): string[] {
  const s = SLIM_SHORT_SIDE;
  return [
    "-y", "-hide_banner", "-nostdin", "-i", input,
    "-map", "0:v:0", "-map", "0:a:0?",
    "-vf", `scale=w='if(gt(iw,ih),-2,min(${s},iw))':h='if(gt(iw,ih),min(${s},ih),-2)'`,
    "-c:v", "libx264", "-preset", "veryfast", "-crf", "24", "-pix_fmt", "yuv420p",
    "-c:a", "aac", "-b:a", "128k", "-movflags", "+faststart",
    output,
  ];
}

/** The lighter copy's key: next to the original, "-720p.mp4". */
export const slimKey = (storageKey: string) => `${storageKey.replace(/\.[^./]+$/, "")}-${SLIM_SHORT_SIDE}p.mp4`;

function runFfmpeg(args: string[]): Promise<void> {
  return new Promise((resolve, reject) => {
    // Lower priority than renders and the web server: this is housekeeping.
    const child = spawn("nice", ["-n", "15", process.env.FFMPEG_PATH || "ffmpeg", ...args], { stdio: ["ignore", "ignore", "pipe"] });
    let stderr = "";
    child.stderr.on("data", (chunk) => { stderr = (stderr + chunk).slice(-2000); });
    child.on("error", reject);
    child.on("close", (code) => (code === 0 ? resolve() : reject(new Error(`ffmpeg exited ${code}: ${stderr.trim().split("\n").pop() || ""}`))));
  });
}

async function materialize(storage: StorageProvider, storageKey: string) {
  if (storage instanceof LocalStorageProvider) return { filePath: storage.getAbsoluteFilePath(storageKey), cleanup: async () => {} };
  const dir = await fs.mkdtemp(path.join(os.tmpdir(), "mokusocial-slim-src-"));
  const filePath = path.join(dir, path.basename(storageKey) || "source.mp4");
  const { body } = await storage.getStream(storageKey);
  await pipeline(body, createWriteStream(filePath));
  return { filePath, cleanup: () => fs.rm(dir, { recursive: true, force: true }) };
}

/** True while a render of this content is queued or running (its source must not change under it). */
async function renderBusy(contentId: string): Promise<boolean> {
  const outputs = await db.select({ id: schema.contentOutputs.id }).from(schema.contentOutputs).where(eq(schema.contentOutputs.contentId, contentId));
  if (!outputs.length) return false;
  const busy = await db.select({ id: schema.renders.id }).from(schema.renders)
    .where(and(inArray(schema.renders.outputId, outputs.map((output) => output.id)), inArray(schema.renders.status, ["pending", "queued", "processing", "rendering"]))).limit(1);
  return busy.length > 0;
}

/**
 * Returns "retry" when a render is running (the caller re-queues the job later), else the state
 * written to the asset.
 */
export async function slimSourceVideo(assetId: string, storage: StorageProvider = getStorageProvider()): Promise<SlimState | "retry" | null> {
  const [asset] = await db.select().from(schema.mediaAssets).where(eq(schema.mediaAssets.id, assetId)).limit(1);
  // Source videos only: a render (or a reel's cover), even one stored without its render id, stays.
  if (!asset || asset.type !== "video" || asset.renderId || asset.role === "render" || asset.role === "cover") return null;
  const metadata = (asset.metadata || {}) as Record<string, any>;
  if (metadata.slim?.status === "done") return metadata.slim as SlimState;
  if (await renderBusy(asset.contentId)) return "retry";

  const at = new Date().toISOString();
  const workDir = await fs.mkdtemp(path.join(os.tmpdir(), "mokusocial-slim-"));
  const source = await materialize(storage, asset.storageKey);
  let state: SlimState;
  let update: Partial<typeof schema.mediaAssets.$inferInsert> = {};
  const oldKeys: string[] = [];
  try {
    const before = await storage.getSize(asset.storageKey);
    const output = path.join(workDir, "slim.mp4");
    await runFfmpeg(slimVideoArgs(source.filePath, output));
    const after = (await fs.stat(output)).size;
    if (after > before * (1 - SLIM_MIN_SAVING)) {
      state = { status: "skipped", at, reason: "Versi 720p tidak lebih ringan dari aslinya." };
    } else {
      const storageKey = slimKey(asset.storageKey);
      await storage.putFile(storageKey, output, "video/mp4");
      const probe = await mediaProcessingService.probeMedia(output).catch(() => null as any);
      state = { status: "done", at, from: { storageKey: asset.storageKey, size: before, width: asset.width, height: asset.height }, size: after };
      update = { storageKey, mimeType: "video/mp4", width: probe?.width ?? asset.width, height: probe?.height ?? asset.height };
      oldKeys.push(asset.storageKey);
      // The H.264 copy plays everywhere: an HEVC original's browser preview is no longer needed.
      const previewKey = metadata.browserPreview?.storageKey;
      if (typeof previewKey === "string" && previewKey && previewKey !== asset.storageKey) oldKeys.push(previewKey);
    }
  } catch (error: any) {
    state = { status: "failed", at, error: String(error?.message || error).slice(0, 300) };
  } finally {
    await source.cleanup().catch(() => {});
    await fs.rm(workDir, { recursive: true, force: true }).catch(() => {});
  }
  const nextMetadata: Record<string, any> = { ...metadata, slim: state };
  if (state.status === "done") nextMetadata.browserPreview = { status: "native", codec: "h264" };
  await db.update(schema.mediaAssets).set({ ...update, metadata: nextMetadata }).where(eq(schema.mediaAssets.id, asset.id));
  // Only after the row points at the copy; the original is not shared (Daur ulang links its own keys).
  for (const key of oldKeys) await storage.delete(key).catch(() => {});
  return state;
}
