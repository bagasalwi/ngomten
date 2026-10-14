import { createHash } from "node:crypto";
import { StoragePath } from "@mokusocial/storage";
import type { MediaImportPayload } from "@mokusocial/shared";

/**
 * `media.import`: one more video for a content from a link (Reels Compare's media B), through the
 * same yt-dlp import as a content's own source (the platforms, the 300 MB / 20 minute limits and
 * their Indonesian rejections). The asset id follows from the content and the link, so the editor
 * finds it when the job is done and a second import of the same link is a no-op.
 */
export const linkedMediaAssetId = (contentId: string, url: string) =>
  `ast_link_${contentId}_${createHash("sha256").update(url.trim()).digest("hex").slice(0, 16)}`.slice(0, 128);

interface DownloadedVideo {
  cleanup: () => Promise<void>;
  media: Array<{ filePath: string; size: number; filename: string; contentType: string; width?: number; height?: number; duration?: number; metadata?: Record<string, unknown> }>;
}
export interface MediaImportDeps {
  download: (url: string) => Promise<DownloadedVideo>;
  putFile: (key: string, filePath: string, contentType: string) => Promise<void>;
  contentExists: (contentId: string) => Promise<boolean>;
  assetExists: (assetId: string) => Promise<boolean>;
  insertAsset: (asset: Record<string, unknown>) => Promise<void>;
}

export async function importLinkedMedia(payload: MediaImportPayload, deps: MediaImportDeps): Promise<{ assetId: string; created: boolean }> {
  const { contentId, url } = payload;
  if (typeof contentId !== "string" || typeof url !== "string" || !url.trim()) throw new Error("Payload impor media tidak valid.");
  const assetId = linkedMediaAssetId(contentId, url);
  if (!(await deps.contentExists(contentId))) throw new Error(`Content ${contentId} not found`);
  if (await deps.assetExists(assetId)) return { assetId, created: false };
  const downloaded = await deps.download(url);
  try {
    const media = downloaded.media[0];
    if (!media) throw new Error("Video tidak dapat diunduh dari link ini.");
    const storageKey = StoragePath.sourceMedia(contentId, `link-${assetId.slice(-16)}-${media.filename}`);
    await deps.putFile(storageKey, media.filePath, media.contentType);
    await deps.insertAsset({
      id: assetId,
      contentId,
      role: "source",
      type: "video",
      mimeType: media.contentType,
      storageKey,
      originalFilename: media.filename,
      width: media.width || null,
      height: media.height || null,
      duration: media.duration || null,
      metadata: { ...(media.metadata || {}), byteSize: media.size, importedFrom: url, importedFor: "secondary", importedAt: new Date().toISOString(), ...(payload.requestedBy ? { importedBy: payload.requestedBy } : {}) },
    });
    return { assetId, created: true };
  } finally {
    await downloaded.cleanup();
  }
}
