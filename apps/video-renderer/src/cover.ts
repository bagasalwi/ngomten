import fs from "node:fs/promises";
import path from "node:path";
import { COVER_HEIGHT, COVER_WIDTH, coverFrameSeconds, resolveCoverConfig, type OutputCoverConfig } from "@mokusocial/shared";
import { LocalStorageProvider, type StorageProvider } from "@mokusocial/storage";
import { runRenderProcess } from "./process";
import { copyStoredMediaToFile } from "./source-file";

/** Fill 1080 × 1920 and crop the overflow, the way Reels shows a cover. */
export const COVER_FILTER = `scale=${COVER_WIDTH}:${COVER_HEIGHT}:force_original_aspect_ratio=increase:flags=lanczos,crop=${COVER_WIDTH}:${COVER_HEIGHT},setsar=1`;

/** One JPEG frame of the rendered video. `-ss` before `-i` seeks fast and exactly on re-encode. */
export function coverFrameArgs(videoPath: string, seconds: number, outPath: string): string[] {
  return ["-y", "-ss", Math.max(0, seconds).toFixed(3), "-i", videoPath, "-frames:v", "1", "-vf", COVER_FILTER, "-q:v", "2", "-update", "1", outPath];
}

/** An uploaded image fitted to the 9:16 cover. */
export function coverImageArgs(imagePath: string, outPath: string): string[] {
  return ["-y", "-i", imagePath, "-frames:v", "1", "-vf", COVER_FILTER, "-q:v", "2", "-update", "1", outPath];
}

/** Next to the render, so rendered-file cleanup treats it like the video. */
export function coverStorageKey(contentId: string, outputId: string, version: number): string {
  return `content/${contentId}/outputs/${outputId}/video/cover-v${version}.jpg`;
}

type AssetRow = { id: string; contentId: string; type: string; storageKey: string; originalFilename?: string | null };
export interface RenderCoverDeps {
  storage: Pick<StorageProvider, "putFile" | "getStream">;
  run: (command: string, args: string[]) => Promise<unknown>;
  findAsset: (id: string) => Promise<AssetRow | undefined>;
  insertAsset: (row: Record<string, unknown>) => Promise<unknown>;
}
export interface RenderCoverInput {
  output: { id: string; contentId: string; config?: Record<string, any> | null };
  renderId: string;
  version: number;
  /** The rendered MP4 on disk. */
  videoPath: string;
  durationSeconds?: number | null;
  tmpDir: string;
  /** Download name without extension, e.g. the sanitised content title. */
  filenameBase: string;
}

async function hasFile(file: string): Promise<boolean> {
  return fs.stat(file).then((stat) => stat.size > 0, () => false);
}

/**
 * After a successful render: write the cover JPEG and record it as a media
 * asset (role "cover") tied to the render. A missing upload falls back to the
 * first frame; a seek past the end retries at the first frame.
 */
export async function createRenderCover(input: RenderCoverInput, deps: RenderCoverDeps): Promise<{ assetId: string; storageKey: string; cover: OutputCoverConfig }> {
  let cover = resolveCoverConfig(input.output.config?.cover);
  const outPath = path.join(input.tmpDir, "cover.jpg");
  await fs.rm(outPath, { force: true });

  if (cover.mode === "upload") {
    const asset = await deps.findAsset(cover.assetId!);
    if (asset && asset.contentId === input.output.contentId && asset.type === "image") {
      let imagePath: string;
      if (deps.storage instanceof LocalStorageProvider) imagePath = deps.storage.getAbsoluteFilePath(asset.storageKey);
      else {
        imagePath = path.join(input.tmpDir, `cover-source${path.extname(asset.originalFilename || asset.storageKey) || ".jpg"}`);
        await copyStoredMediaToFile(deps.storage, asset.storageKey, imagePath);
      }
      await deps.run("ffmpeg", coverImageArgs(imagePath, outPath));
    } else {
      cover = { mode: "auto" };
    }
  }

  if (cover.mode !== "upload") {
    const seconds = coverFrameSeconds(cover, input.durationSeconds);
    await deps.run("ffmpeg", coverFrameArgs(input.videoPath, seconds, outPath)).catch((error) => { if (seconds === 0) throw error; });
    if (!(await hasFile(outPath)) && seconds > 0) await deps.run("ffmpeg", coverFrameArgs(input.videoPath, 0, outPath));
  }
  if (!(await hasFile(outPath))) throw new Error("Cover tidak berhasil dibuat.");

  const storageKey = coverStorageKey(input.output.contentId, input.output.id, input.version);
  await deps.storage.putFile(storageKey, outPath, "image/jpeg");
  const assetId = `ast_${Date.now()}_cov_${Math.random().toString(36).slice(2, 6)}`;
  await deps.insertAsset({
    id: assetId,
    contentId: input.output.contentId,
    outputId: input.output.id,
    renderId: input.renderId,
    role: "cover",
    type: "image",
    mimeType: "image/jpeg",
    storageKey,
    originalFilename: `${input.filenameBase}-cover.jpg`,
    width: COVER_WIDTH,
    height: COVER_HEIGHT,
    metadata: { cover },
  });
  return { assetId, storageKey, cover };
}

/** Production wiring: database lookups and the bounded ffmpeg runner. */
export async function defaultCoverDeps(storage: RenderCoverDeps["storage"]): Promise<RenderCoverDeps> {
  const [{ db, schema }, { eq }] = await Promise.all([import("@mokusocial/database"), import("drizzle-orm")]);
  return {
    storage,
    run: (command, args) => runRenderProcess(command, args, { timeoutMs: 60_000 }),
    findAsset: async (id) => (await db.select().from(schema.mediaAssets).where(eq(schema.mediaAssets.id, id)).limit(1))[0],
    insertAsset: (row) => db.insert(schema.mediaAssets).values(row as any),
  };
}
