import path from "node:path";
import { StoragePath } from "@ngomten/storage";

/**
 * Buat ulang (CONTENT_REGENERATE): a content whose files were removed (Hapus file) gets them back
 * and its rendered outputs are rendered again. Each source asset row kept by Hapus file
 * (`metadata.purged`) is filled again under the same id, so every design that names it still works:
 * - from its own address (a site adapter's media, Bedah and Rilis minggu ini pictures, tweet photos);
 * - from the content's link (yt-dlp or the X downloader), matched by kind in the order they came;
 * - from the link a video was imported from (Reels Compare media B);
 * - from the Pustaka file it was copied from.
 * An upload has no other copy and stays empty (listed as lost). Video frames are made again and
 * the pages and designs that named an old frame get the new one with the same number.
 */
export interface DownloadedFile {
  filePath: string;
  filename: string;
  type: string;
  contentType: string;
  width?: number | null;
  height?: number | null;
  duration?: number | null;
  size?: number | null;
  metadata?: Record<string, unknown>;
}

export interface RegenerateAsset {
  id: string;
  role: string;
  type: string;
  storageKey: string;
  createdAt?: Date | string | null;
  metadata: Record<string, any> | null;
}

export interface RegenerateDeps {
  content(contentId: string): Promise<{ id: string; sourceUrl: string | null; mediaPurgedAt: Date | string | null; mediaPurge: any } | null>;
  assets(contentId: string): Promise<RegenerateAsset[]>;
  /** Every media file at a content link (yt-dlp, the X downloader or a site adapter), in order. */
  downloadLink(url: string): Promise<{ files: DownloadedFile[]; cleanup: () => Promise<void> }>;
  /** One file from its own address. */
  downloadUrl(url: string): Promise<{ files: DownloadedFile[]; cleanup: () => Promise<void> }>;
  /** One video from a link (an imported media B). */
  downloadVideo(url: string): Promise<{ files: DownloadedFile[]; cleanup: () => Promise<void> }>;
  /** The storage key of a Pustaka file, or null when it is gone. */
  libraryKey(libraryAssetId: string): Promise<string | null>;
  putFile(key: string, filePath: string, contentType: string): Promise<void>;
  copy(fromKey: string, toKey: string): Promise<void>;
  checksum(filePath: string): Promise<string>;
  updateAsset(id: string, fields: Record<string, unknown>): Promise<void>;
  deleteAssets(ids: string[]): Promise<void>;
  /** Makes the content's video frames (after the sources are back); the new frame rows. */
  makeFrames(contentId: string): Promise<Array<{ id: string; storageKey: string }>>;
  /** Replaces asset ids in the content's output configs and carousel pages. */
  renameAssetIds(contentId: string, rename: Map<string, string>): Promise<void>;
  render(outputId: string): Promise<boolean>;
  finish(contentId: string, lost: string[]): Promise<void>;
}

export interface RegenerateResult { restored: string[]; lost: string[]; frames: number; renders: number }

const kindOf = (type: string) => (type === "video" ? "video" : type === "image" ? "image" : type);
const frameNumber = (key: string) => Number(/frame-(\d+)\.jpg$/.exec(key)?.[1] || 0);

export async function regenerateContent(contentId: string, deps: RegenerateDeps): Promise<RegenerateResult> {
  const content = await deps.content(contentId);
  if (!content) throw new Error(`Content ${contentId} not found`);
  if (!content.mediaPurgedAt) return { restored: [], lost: [], frames: 0, renders: 0 };
  const assets = await deps.assets(contentId);
  const purged = assets.filter((asset) => asset.role === "source" && asset.metadata?.purged);
  const restored: string[] = [];
  const lost: string[] = [];

  const fill = async (asset: RegenerateAsset, file: DownloadedFile, extra: Record<string, unknown> = {}) => {
    // Same key when the file kind is the same; a new name when the site now gives another format.
    const key = path.extname(asset.storageKey).toLowerCase() === path.extname(file.filename).toLowerCase() ? asset.storageKey : StoragePath.sourceMedia(contentId, file.filename);
    await deps.putFile(key, file.filePath, file.contentType);
    const { purged: _purged, ...meta } = asset.metadata || {};
    await deps.updateAsset(asset.id, {
      storageKey: key, mimeType: file.contentType, width: file.width ?? null, height: file.height ?? null, duration: file.duration ?? null, sizeBytes: file.size ?? null,
      metadata: { ...meta, ...(file.metadata || {}), ...extra, sourceChecksum: await deps.checksum(file.filePath), byteSize: file.size ?? null, restoredAt: new Date().toISOString() },
    });
    restored.push(asset.id);
  };

  const ownUrl = (asset: RegenerateAsset) => typeof asset.metadata?.sourceUrl === "string" && /^https?:\/\//.test(asset.metadata.sourceUrl);
  for (const asset of purged.filter((item) => !item.metadata?.importedFrom && !item.metadata?.libraryAssetId && ownUrl(item))) {
    const download = await deps.downloadUrl(asset.metadata!.sourceUrl);
    try {
      if (download.files[0]) await fill(asset, download.files[0]); else lost.push(asset.id);
    } finally {
      await download.cleanup();
    }
  }
  // From the content's link: one download for all of them, matched by kind in their original order.
  const fromLink = purged.filter((asset) => !asset.metadata?.importedFrom && !asset.metadata?.libraryAssetId && !ownUrl(asset) && content.sourceUrl && asset.metadata?.importedAt);
  if (fromLink.length && content.sourceUrl) {
    const download = await deps.downloadLink(content.sourceUrl);
    try {
      const unused = [...download.files];
      for (const asset of [...fromLink].sort((a, b) => String(a.createdAt ?? "").localeCompare(String(b.createdAt ?? "")))) {
        const index = unused.findIndex((file) => kindOf(file.type) === kindOf(asset.type));
        if (index < 0) { lost.push(asset.id); continue; }
        await fill(asset, unused.splice(index, 1)[0]);
      }
    } finally {
      await download.cleanup();
    }
  }
  for (const asset of purged.filter((item) => typeof item.metadata?.importedFrom === "string")) {
    const download = await deps.downloadVideo(asset.metadata!.importedFrom);
    try {
      if (download.files[0]) await fill(asset, download.files[0]); else lost.push(asset.id);
    } finally {
      await download.cleanup();
    }
  }
  for (const asset of purged.filter((item) => typeof item.metadata?.libraryAssetId === "string")) {
    const key = await deps.libraryKey(asset.metadata!.libraryAssetId);
    if (!key) { lost.push(asset.id); continue; }
    await deps.copy(key, asset.storageKey);
    const { purged: _purged, ...meta } = asset.metadata || {};
    await deps.updateAsset(asset.id, { metadata: { ...meta, restoredAt: new Date().toISOString() } });
    restored.push(asset.id);
  }
  for (const asset of purged) if (!restored.includes(asset.id) && !lost.includes(asset.id)) lost.push(asset.id);

  // Frames: made again from the video; names in pages and designs move to the frame with the same number.
  // Frames whose file was kept (only the video had gone, Setelah tayang) stay as they are.
  const oldFrames = assets.filter((asset) => asset.role === "frame" && asset.metadata?.purged);
  let frames = 0;
  if (oldFrames.length) {
    await deps.deleteAssets(oldFrames.map((frame) => frame.id));
    const made = restored.length ? await deps.makeFrames(contentId) : [];
    frames = made.length;
    const byNumber = new Map(made.map((frame) => [frameNumber(frame.storageKey), frame.id]));
    const rename = new Map<string, string>();
    for (const frame of oldFrames) { const next = byNumber.get(frameNumber(frame.storageKey)); if (next && next !== frame.id) rename.set(frame.id, next); }
    if (rename.size) await deps.renameAssetIds(contentId, rename);
  }

  // The outputs that were rendered before, rendered again (only when their media came back).
  let renders = 0;
  const outputs: string[] = Array.isArray(content.mediaPurge?.outputs) ? content.mediaPurge.outputs : [];
  if (restored.length || !purged.length) for (const outputId of outputs) if (await deps.render(outputId)) renders++;

  await deps.finish(contentId, lost);
  return { restored, lost, frames, renders };
}
