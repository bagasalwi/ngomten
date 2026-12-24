/**
 * A video uploaded with a new content (`ast_upload_…`) is stored by the web route without its size
 * or length, so the editor counted it as 0 seconds (Gabung video & foto's total, its 15-minute
 * check). The worker measures such videos once, when it processes the content.
 */
import type { ProbedVideo } from "@ngomten/video-renderer/src/probe";

type Asset = { id: string; type: string; role: string; storageKey: string; duration?: number | null; width?: number | null; height?: number | null; metadata?: any };

export interface VideoSizeDeps {
  materialize(storageKey: string): Promise<{ filePath: string; cleanup(): Promise<void> }>;
  probe(filePath: string): Promise<ProbedVideo | null>;
  save(assetId: string, size: { width: number; height: number; duration: number }): Promise<void>;
}

/** The assets with the missing sizes of their source videos filled in; a video that cannot be read stays as it was. */
export async function fillVideoSizes<T extends Asset>(assets: T[], deps: VideoSizeDeps): Promise<T[]> {
  const result: T[] = [];
  for (const asset of assets) {
    const missing = asset.type === "video" && asset.role === "source" && !(Number(asset.duration) > 0) && !asset.metadata?.purged;
    if (!missing) { result.push(asset); continue; }
    let file: { filePath: string; cleanup(): Promise<void> } | null = null;
    try {
      file = await deps.materialize(asset.storageKey);
      const probed = await deps.probe(file.filePath);
      if (!probed) { result.push(asset); continue; }
      const size = { width: probed.width, height: probed.height, duration: probed.duration };
      await deps.save(asset.id, size);
      result.push({ ...asset, ...size });
    } catch (error) {
      console.warn(`[video-size] ${asset.id} not measured`, error);
      result.push(asset);
    } finally {
      await file?.cleanup().catch(() => {});
    }
  }
  return result;
}
