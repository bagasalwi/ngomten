import fs from "node:fs/promises";
import path from "node:path";
import { COVER_HEIGHT, COVER_WIDTH, coverFrameSeconds, resolveCoverConfig, type OutputCoverConfig } from "@ngomten/shared";
import { LocalStorageProvider, type StorageProvider } from "@ngomten/storage";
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

/** A photo for a cover design: one frame (video) or the image, at most 1920 wide, never cropped. */
export function coverPhotoArgs(sourcePath: string, seconds: number | null, outPath: string): string[] {
  return ["-y", ...(seconds === null ? [] : ["-ss", Math.max(0, seconds).toFixed(3)]), "-i", sourcePath, "-frames:v", "1", "-vf", "scale='min(1920,iw)':-2:flags=lanczos,setsar=1", "-q:v", "2", "-update", "1", outPath];
}

/** Next to the render, so rendered-file cleanup treats it like the video. */
export function coverStorageKey(contentId: string, outputId: string, version: number): string {
  return `content/${contentId}/outputs/${outputId}/video/cover-v${version}.jpg`;
}

type AssetRow = { id: string; contentId: string; type: string; storageKey: string; originalFilename?: string | null };
export interface RenderCoverDeps {
  storage: Pick<StorageProvider, "putFile" | "getStream" | "exists" | "get">;
  run: (command: string, args: string[]) => Promise<unknown>;
  findAsset: (id: string) => Promise<AssetRow | undefined>;
  insertAsset: (row: Record<string, unknown>) => Promise<unknown>;
  /** Cover designs: draw the template with the photo (a JPEG on disk) into a 1080 × 1920 PNG. */
  renderDesign?: (cover: OutputCoverConfig, photoPath: string, outPath: string, contentId: string) => Promise<void>;
}
export interface RenderCoverInput {
  output: { id: string; contentId: string; config?: Record<string, any> | null };
  renderId: string;
  version: number;
  /** The rendered MP4 on disk. */
  videoPath: string;
  durationSeconds?: number | null;
  /** A cut video: the reel's second at a second of the source (picked frames are in the source's seconds). */
  inReel?: (seconds: number) => number;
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

  if (cover.mode === "design") {
    // A design that cannot be drawn (missing photo, browser trouble) falls back to the first frame.
    const made = await designCover(cover, input, deps, outPath).catch((error) => { console.warn("[cover] design skipped:", error?.message || error); return false; });
    if (!made) cover = { mode: "auto" };
  }

  if (cover.mode === "auto" || cover.mode === "frame") {
    const seconds = coverFrameSeconds(cover, input.durationSeconds, input.inReel);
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

async function localFile(asset: AssetRow, deps: RenderCoverDeps, tmpDir: string, name: string): Promise<string> {
  if (deps.storage instanceof LocalStorageProvider) return deps.storage.getAbsoluteFilePath(asset.storageKey);
  const file = path.join(tmpDir, `${name}${path.extname(asset.originalFilename || asset.storageKey) || ".bin"}`);
  await copyStoredMediaToFile(deps.storage, asset.storageKey, file);
  return file;
}

/**
 * The design's photo: the chosen image, or a frame of the content's source video (clean, without the
 * Reel's own titles), else a frame of the render; then the template drawn around it.
 */
async function designCover(cover: OutputCoverConfig, input: RenderCoverInput, deps: RenderCoverDeps, outPath: string): Promise<boolean> {
  if (!deps.renderDesign) return false;
  const photoPath = path.join(input.tmpDir, "cover-photo.jpg");
  await fs.rm(photoPath, { force: true });
  const asset = cover.assetId ? await deps.findAsset(cover.assetId) : undefined;
  if (asset && asset.contentId === input.output.contentId && (asset.type === "image" || asset.type === "video")) {
    const source = await localFile(asset, deps, input.tmpDir, "cover-design-source");
    await deps.run("ffmpeg", coverPhotoArgs(source, asset.type === "video" ? cover.timeSeconds || 0 : null, photoPath));
  } else {
    await deps.run("ffmpeg", coverPhotoArgs(input.videoPath, coverFrameSeconds({ mode: "frame", timeSeconds: cover.timeSeconds || 0 }, input.durationSeconds, input.inReel), photoPath));
  }
  if (!(await hasFile(photoPath))) return false;
  const pngPath = path.join(input.tmpDir, "cover-design.png");
  await fs.rm(pngPath, { force: true });
  await deps.renderDesign(cover, photoPath, pngPath, input.output.contentId);
  if (!(await hasFile(pngPath))) return false;
  await deps.run("ffmpeg", coverImageArgs(pngPath, outPath));
  return hasFile(outPath);
}

/** Production wiring: database lookups and the bounded ffmpeg runner. */
export async function defaultCoverDeps(storage: RenderCoverDeps["storage"]): Promise<RenderCoverDeps> {
  const [{ db, schema }, { eq }] = await Promise.all([import("@ngomten/database"), import("drizzle-orm")]);
  return {
    storage,
    run: (command, args) => runRenderProcess(command, args, { timeoutMs: 60_000 }),
    findAsset: async (id) => (await db.select().from(schema.mediaAssets).where(eq(schema.mediaAssets.id, id)).limit(1))[0],
    insertAsset: (row) => db.insert(schema.mediaAssets).values(row as any),
    renderDesign: async (cover, photoPath, outPath, contentId) => {
      const [{ reelsCoverHtml }, { renderBrowserPool, withBrowserContext }, { loadWorkspaceBrand, resolveBrandAssets }] = await Promise.all([
        import("../../../packages/template-engine/src/index"), import("../../image-renderer/src/browser"), import("../../image-renderer/src/brand-assets"),
      ]);
      const photo = `data:image/jpeg;base64,${(await fs.readFile(photoPath)).toString("base64")}`;
      // The workspace's own logo (Stiker covers draw it; no logo when the workspace has none).
      const [content] = await db.select({ workspaceId: schema.contents.workspaceId }).from(schema.contents).where(eq(schema.contents.id, contentId)).limit(1);
      const files = await resolveBrandAssets(await loadWorkspaceBrand(content?.workspaceId), storage as StorageProvider);
      const html = reelsCoverHtml({ templateId: cover.templateId || "", title: cover.title, badge: cover.badge, subtitle: cover.subtitle, rubrik: cover.rubrik, theme: cover.theme, logoScale: cover.logoScale, imageUrl: photo, logoUrl: files.primaryLogo, brand: files.brand });
      await withBrowserContext(renderBrowserPool, { viewport: { width: COVER_WIDTH, height: COVER_HEIGHT }, deviceScaleFactor: 1 }, async (context) => {
        const page = await context.newPage();
        await page.setContent(html, { waitUntil: "load" });
        await page.waitForFunction(() => document.body.dataset.layoutReady === "true", null, { timeout: 5000 }).catch(() => undefined);
        await page.screenshot({ path: outPath, type: "png", clip: { x: 0, y: 0, width: COVER_WIDTH, height: COVER_HEIGHT } });
      });
    },
  };
}
