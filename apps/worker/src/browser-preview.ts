/**
 * Adds H.264 preview copies for source videos the browser cannot play (HEVC from TikTok and phones).
 * Runs from the main worker lane in the background: one video at a time, newest first, and each
 * video is handled once (metadata.browserPreview records native / ready / failed).
 */
import { spawn } from "node:child_process";
import fs from "node:fs/promises";
import os from "node:os";
import path from "node:path";
import { createWriteStream } from "node:fs";
import { pipeline } from "node:stream/promises";
import { and, desc, eq, sql } from "drizzle-orm";
import { db, schema } from "@mokusocial/database";
import { getStorageProvider, LocalStorageProvider, type StorageProvider } from "@mokusocial/storage";
import { browserPreviewArgs, browserPreviewKey, mediaProcessingService, needsBrowserPreview, type BrowserPreviewState } from "@mokusocial/media-processing";

type Asset = { id: string; storageKey: string; metadata: any };

export interface BrowserPreviewDeps {
  storage: Pick<StorageProvider, "getStream" | "putFile">;
  probeCodec(filePath: string): Promise<string | undefined>;
  transcode(input: string, output: string): Promise<void>;
  /** A local path for the stored original (the file itself on local storage, else a temp copy). */
  materialize(asset: Asset): Promise<{ filePath: string; cleanup(): Promise<void> }>;
  save(assetId: string, state: BrowserPreviewState): Promise<void>;
}

/** Probe one asset and, when needed, store its H.264 copy. Returns the recorded state. */
export async function ensureBrowserPreview(asset: Asset, deps: BrowserPreviewDeps): Promise<BrowserPreviewState> {
  const source = await deps.materialize(asset);
  let state: BrowserPreviewState;
  let codec: string | undefined;
  const workDir = await fs.mkdtemp(path.join(os.tmpdir(), "mokusocial-preview-"));
  try {
    codec = await deps.probeCodec(source.filePath);
    if (!needsBrowserPreview(codec)) {
      state = { status: "native", codec: codec || "h264" };
    } else {
      const output = path.join(workDir, "preview.mp4");
      await deps.transcode(source.filePath, output);
      const storageKey = browserPreviewKey(asset.storageKey);
      await deps.storage.putFile(storageKey, output, "video/mp4");
      state = { status: "ready", codec: codec || "unknown", storageKey };
    }
  } catch (error: any) {
    state = { status: "failed", ...(codec ? { codec } : {}), error: String(error?.message || error).slice(0, 300), at: new Date().toISOString() };
  } finally {
    await source.cleanup().catch(() => {});
    await fs.rm(workDir, { recursive: true, force: true }).catch(() => {});
  }
  await deps.save(asset.id, state);
  return state;
}

function runFfmpeg(args: string[]): Promise<void> {
  return new Promise((resolve, reject) => {
    // Lower priority than renders and the web server; previews are not urgent.
    const child = spawn("nice", ["-n", "10", process.env.FFMPEG_PATH || "ffmpeg", ...args], { stdio: ["ignore", "ignore", "pipe"] });
    let stderr = "";
    child.stderr.on("data", (chunk) => { stderr = (stderr + chunk).slice(-2000); });
    child.on("error", reject);
    child.on("close", (code) => (code === 0 ? resolve() : reject(new Error(`ffmpeg exited ${code}: ${stderr.trim().split("\n").pop() || ""}`))));
  });
}

export function defaultBrowserPreviewDeps(storage: StorageProvider = getStorageProvider()): BrowserPreviewDeps {
  return {
    storage,
    probeCodec: async (filePath) => (await mediaProcessingService.probeMedia(filePath)).codec,
    transcode: (input, output) => runFfmpeg(browserPreviewArgs(input, output)),
    async materialize(asset) {
      if (storage instanceof LocalStorageProvider) return { filePath: storage.getAbsoluteFilePath(asset.storageKey), cleanup: async () => {} };
      const dir = await fs.mkdtemp(path.join(os.tmpdir(), "mokusocial-preview-src-"));
      const filePath = path.join(dir, path.basename(asset.storageKey) || "source.mp4");
      const { body } = await storage.getStream(asset.storageKey);
      await pipeline(body, createWriteStream(filePath));
      return { filePath, cleanup: () => fs.rm(dir, { recursive: true, force: true }) };
    },
    async save(assetId, state) {
      const [row] = await db.select({ metadata: schema.mediaAssets.metadata }).from(schema.mediaAssets).where(eq(schema.mediaAssets.id, assetId)).limit(1);
      if (!row) return;
      await db.update(schema.mediaAssets).set({ metadata: { ...((row.metadata as any) || {}), browserPreview: state } }).where(eq(schema.mediaAssets.id, assetId));
    },
  };
}

/** The newest source video that has not been checked yet. */
async function nextUncheckedVideo(): Promise<Asset | undefined> {
  const [row] = await db
    .select({ id: schema.mediaAssets.id, storageKey: schema.mediaAssets.storageKey, metadata: schema.mediaAssets.metadata })
    .from(schema.mediaAssets)
    .where(and(eq(schema.mediaAssets.type, "video"), eq(schema.mediaAssets.role, "source"), sql`JSON_EXTRACT(${schema.mediaAssets.metadata}, '$.browserPreview') IS NULL`))
    .orderBy(desc(schema.mediaAssets.createdAt))
    .limit(1);
  return row as Asset | undefined;
}

let running = false;

/**
 * Background pass: works through unchecked videos one by one, then returns. Single-flight, so the
 * worker loop can call it on every tick without stacking transcodes.
 */
export async function sweepBrowserPreviews(deps: BrowserPreviewDeps = defaultBrowserPreviewDeps(), maxPerPass = 20): Promise<number> {
  if (running) return 0;
  running = true;
  let handled = 0;
  try {
    for (; handled < maxPerPass; handled++) {
      const asset = await nextUncheckedVideo();
      if (!asset) break;
      const state = await ensureBrowserPreview(asset, deps);
      if (state.status === "ready") console.log(`[BrowserPreview] ${asset.id}: ${state.codec} → H.264 copy`);
      else if (state.status === "failed") console.warn(`[BrowserPreview] ${asset.id}: ${state.error}`);
    }
  } finally {
    running = false;
  }
  return handled;
}
