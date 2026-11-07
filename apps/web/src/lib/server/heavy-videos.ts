import { db, schema } from "@mokusocial/database";
import { getStorageProvider } from "@mokusocial/storage";
import { JobType } from "@mokusocial/shared";
import { and, asc, eq, inArray, isNull, lt, notInArray } from "drizzle-orm";
import { RENDERED_ASSET_ROLES } from "$lib/asset-roles";

/**
 * Aset → "Video sumber besar": source videos of contents older than HEAVY_AFTER_DAYS, at least
 * HEAVY_MIN_BYTES on disk and above 720p, that can be made lighter ("Perkecil ke 720p", the
 * worker's media.slim job). Their designs and renders keep working on the lighter copy.
 */
export const HEAVY_AFTER_DAYS = 30;
export const HEAVY_MIN_BYTES = 20 * 1024 * 1024;
const SCAN_LIMIT = 300;

export interface HeavyVideo {
  id: string;
  contentId: string;
  contentTitle: string;
  width: number | null;
  height: number | null;
  duration: number | null;
  size: number;
  queued: boolean;
  /** "skipped" or "failed" from an earlier try, with its reason. */
  note: string | null;
}

/** Already above 720p (unknown sizes count as above, the worker checks). */
const aboveTarget = (width?: number | null, height?: number | null) => !width || !height || Math.min(width, height) > 720;

export async function listHeavyVideos(workspaceId: string): Promise<{ videos: HeavyVideo[]; totalBytes: number }> {
  const cutoff = new Date(Date.now() - HEAVY_AFTER_DAYS * 86_400_000);
  const rows = await db.select({
    id: schema.mediaAssets.id, storageKey: schema.mediaAssets.storageKey, width: schema.mediaAssets.width, height: schema.mediaAssets.height,
    duration: schema.mediaAssets.duration, metadata: schema.mediaAssets.metadata, contentId: schema.contents.id, contentTitle: schema.contents.title,
  }).from(schema.mediaAssets).innerJoin(schema.contents, eq(schema.contents.id, schema.mediaAssets.contentId))
    .where(and(eq(schema.contents.workspaceId, workspaceId), isNull(schema.contents.deletedAt), eq(schema.mediaAssets.type, "video"), isNull(schema.mediaAssets.renderId),
      notInArray(schema.mediaAssets.role, [...RENDERED_ASSET_ROLES]), lt(schema.contents.createdAt, cutoff)))
    .orderBy(asc(schema.contents.createdAt)).limit(SCAN_LIMIT);
  const candidates = rows.filter((row) => (row.metadata as any)?.slim?.status !== "done" && aboveTarget(row.width, row.height));
  if (!candidates.length) return { videos: [], totalBytes: 0 };
  const queued = await queuedSlimAssetIds(candidates.map((row) => row.id));
  const storage = getStorageProvider();
  const sized = await Promise.all(candidates.map(async (row) => ({ row, size: await storage.getSize(row.storageKey).catch(() => 0) })));
  const videos = sized.filter(({ size }) => size >= HEAVY_MIN_BYTES).map(({ row, size }): HeavyVideo => {
    const slim = (row.metadata as any)?.slim;
    return {
      id: row.id, contentId: row.contentId, contentTitle: row.contentTitle || "Tanpa judul", width: row.width, height: row.height,
      duration: row.duration, size, queued: queued.has(row.id),
      note: slim?.status === "skipped" ? slim.reason : slim?.status === "failed" ? "Gagal diperkecil, coba lagi." : null,
    };
  }).sort((a, b) => b.size - a.size);
  return { videos, totalBytes: videos.reduce((sum, video) => sum + video.size, 0) };
}

/** Asset ids with a media.slim job waiting or running. */
export async function queuedSlimAssetIds(assetIds: string[]): Promise<Set<string>> {
  if (!assetIds.length) return new Set();
  const jobs = await db.select({ payload: schema.jobs.payload }).from(schema.jobs)
    .where(and(eq(schema.jobs.type, JobType.MEDIA_SLIM), inArray(schema.jobs.status, ["pending", "running"])));
  const wanted = new Set(assetIds);
  return new Set(jobs.map((job) => String((job.payload as any)?.assetId || "")).filter((id) => wanted.has(id)));
}
