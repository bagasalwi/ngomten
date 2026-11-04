import fs from "node:fs/promises";
import os from "node:os";
import path from "node:path";
import { and, eq } from "drizzle-orm";
import { db, schema } from "@mokusocial/database";
import { getStorageProvider, type StorageProvider } from "@mokusocial/storage";
import { cropDetectArgs, frameExtractArgs, parseCropDetect, planFrameWindows } from "@mokusocial/media-processing";
import { copyStoredMediaToFile } from "../../video-renderer/src/source-file";
import { runRenderProcess } from "../../video-renderer/src/process";
import { removeDir, spawnTool, toolPath } from "@mokusocial/shared/src/platform";

export interface VideoAssetLike {
  id: string;
  storageKey: string;
  duration?: number | null;
}

export interface FrameRecord {
  id: string;
  storageKey: string;
  width?: number;
  height?: number;
  timeSeconds: number;
  order: number;
}

export interface FrameDeps {
  existingFrameIds(contentId: string): Promise<string[]>;
  copyVideo(storageKey: string, destination: string): Promise<void>;
  runFfmpeg(args: string[]): Promise<void>;
  /** Letterbox crop ("w:h:x:y") of the video, or undefined when there are no bars. */
  detectCrop(input: string, durationSeconds: number): Promise<string | undefined>;
  probeSize(file: string): Promise<{ width?: number; height?: number }>;
  store(key: string, file: string): Promise<void>;
  saveFrames(contentId: string, videoAssetId: string, frames: FrameRecord[]): Promise<void>;
  makeId(index: number): string;
}

export const FRAME_COUNT = 4;

/**
 * Extract representative frames of a content's source video once (media role "frame").
 * Returns the frame asset ids in order; existing frames are reused, failures yield [].
 */
export async function ensureVideoFrames(contentId: string, video: VideoAssetLike, deps: FrameDeps = defaultFrameDeps()): Promise<string[]> {
  const existing = await deps.existingFrameIds(contentId);
  if (existing.length) return existing;
  const dir = await fs.mkdtemp(path.join(os.tmpdir(), "mokusocial-frames-"));
  try {
    const input = path.join(dir, `source${path.extname(video.storageKey) || ".mp4"}`);
    await deps.copyVideo(video.storageKey, input);
    const frames: FrameRecord[] = [];
    const crop = await deps.detectCrop(input, Number(video.duration || 0)).catch(() => undefined);
    for (const [index, window] of planFrameWindows(Number(video.duration || 0), FRAME_COUNT).entries()) {
      const file = path.join(dir, `frame-${index + 1}.jpg`);
      try {
        await deps.runFfmpeg(frameExtractArgs(input, window, file, 30, crop));
        await fs.access(file);
      } catch {
        continue; // One bad window (e.g. past the real end) must not cost the others.
      }
      const key = `content/${contentId}/frames/frame-${index + 1}.jpg`;
      await deps.store(key, file);
      frames.push({ id: deps.makeId(index), storageKey: key, ...(await deps.probeSize(file)), timeSeconds: window.start, order: frames.length });
    }
    if (frames.length) await deps.saveFrames(contentId, video.id, frames);
    return frames.map((frame) => frame.id);
  } finally {
    await removeDir(dir);
  }
}

export function defaultFrameDeps(storage: StorageProvider = getStorageProvider()): FrameDeps {
  return {
    async existingFrameIds(contentId) {
      const rows = await db.select().from(schema.mediaAssets)
        .where(and(eq(schema.mediaAssets.contentId, contentId), eq(schema.mediaAssets.role, "frame")));
      return rows.sort((a, b) => Number(a.metadata?.order ?? 0) - Number(b.metadata?.order ?? 0)).map((row) => row.id);
    },
    copyVideo: (key, destination) => copyStoredMediaToFile(storage, key, destination),
    async runFfmpeg(args) {
      await runRenderProcess("ffmpeg", args, { timeoutMs: 120_000, niceness: 10 });
    },
    detectCrop(input, durationSeconds) {
      // Sample the middle of the video, where letterboxing is stable (intros may differ).
      const start = Math.max(0, durationSeconds / 2 - 3);
      return new Promise((resolve) => {
        const proc = spawnTool(toolPath("ffmpeg"), cropDetectArgs(input, start), { stdio: ["ignore", "ignore", "pipe"], niceness: 10 });
        let stderr = "";
        proc.stderr!.on("data", (chunk) => { stderr = (stderr + chunk).slice(-20_000); });
        const timer = setTimeout(() => proc.kill("SIGKILL"), 60_000);
        proc.on("close", async () => {
          clearTimeout(timer);
          const size = await this.probeSize(input);
          resolve(parseCropDetect(stderr, size.width, size.height));
        });
        proc.on("error", () => { clearTimeout(timer); resolve(undefined); });
      });
    },
    async probeSize(file) {
      try {
        const out = await runRenderProcess("ffprobe", ["-v", "error", "-select_streams", "v:0", "-show_entries", "stream=width,height", "-of", "csv=p=0", file], { timeoutMs: 20_000 });
        const [width, height] = out.trim().split(",").map(Number);
        return Number.isFinite(width) && Number.isFinite(height) ? { width, height } : {};
      } catch {
        return {};
      }
    },
    async store(key, file) {
      await storage.putFile(key, file, "image/jpeg");
    },
    async saveFrames(contentId, videoAssetId, frames) {
      const now = new Date();
      await db.insert(schema.mediaAssets).values(frames.map((frame) => ({
        id: frame.id, contentId, role: "frame", type: "image", mimeType: "image/jpeg",
        storageKey: frame.storageKey, originalFilename: path.basename(frame.storageKey),
        width: frame.width ?? null, height: frame.height ?? null,
        metadata: { fromAssetId: videoAssetId, timeSeconds: frame.timeSeconds, order: frame.order },
        createdAt: now,
      })));
    },
    makeId: (index) => `ast_frame_${Date.now().toString(36)}_${index}_${Math.random().toString(36).slice(2, 6)}`,
  };
}
