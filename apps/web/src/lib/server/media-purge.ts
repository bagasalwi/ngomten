import { and, eq, inArray, isNull, notInArray } from "drizzle-orm";
import { db, schema } from "@ngomten/database";
import { contentEngine } from "@ngomten/content-engine";
import { getStorageProvider } from "@ngomten/storage";
import { JobType } from "@ngomten/shared";
import { invalidateAssetInventory } from "$lib/server/asset-inventory";

/**
 * Hapus file: every file of a content removed from storage (source media, frames, thumbnails,
 * waveforms, previews, rendered videos and images, under content/<id>/ and renders/<outputId>/),
 * while its record stays: the link, caption, designs and pages. Source asset rows stay too, marked
 * `metadata.purged`, so the designs keep pointing at them and Buat ulang can put the files back
 * under the same ids. Asset rows made from the files (frames, renders, covers) are deleted; the
 * renders' history rows stay (the download log names them), the outputs go back to draft.
 *
 * Buat ulang (worker: CONTENT_REGENERATE) fetches each source again: from the content's link, the
 * link a video was imported from, or the Pustaka file it was copied from. An upload has no other
 * copy: it is listed as lost and stays empty.
 */
export interface PurgeRecord {
  /** Outputs that were rendered: Buat ulang renders them again. */
  outputs: string[];
  /** Source assets with no other copy (uploads): Buat ulang cannot bring them back. */
  lost: string[];
}

type Asset = typeof schema.mediaAssets.$inferSelect;
type Content = typeof schema.contents.$inferSelect;

/** Where a source file can be fetched again from; null when nowhere (an upload). */
export function refetchFrom(content: Pick<Content, "sourceUrl">, asset: Pick<Asset, "metadata">): "link" | "imported" | "library" | "url" | null {
  const meta = (asset.metadata || {}) as Record<string, any>;
  if (typeof meta.importedFrom === "string" && meta.importedFrom) return "imported";
  if (typeof meta.libraryAssetId === "string" && meta.libraryAssetId) return "library";
  // A file fetched from its own address (a site adapter's media, Bedah and Rilis minggu ini pictures, tweet photos).
  if (typeof meta.sourceUrl === "string" && /^https?:\/\//.test(meta.sourceUrl)) return "url";
  // Fetched from the content's link by the import (yt-dlp or the X downloader).
  if (content.sourceUrl && meta.importedAt) return "link";
  return null;
}

export interface PurgeResult { id: string; ok: boolean; error?: string; files?: number; lost?: number }

/** Contents with a render in progress are left alone (the renderer is reading their files). */
async function busyContents(contentIds: string[]): Promise<Set<string>> {
  if (!contentIds.length) return new Set();
  const rendering = await db.select({ contentId: schema.contentOutputs.contentId }).from(schema.contentOutputs)
    .where(and(inArray(schema.contentOutputs.contentId, contentIds), eq(schema.contentOutputs.status, "rendering")));
  const jobs = await db.select({ payload: schema.jobs.payload, type: schema.jobs.type }).from(schema.jobs)
    .where(and(inArray(schema.jobs.status, ["pending", "running"]), inArray(schema.jobs.type, [JobType.CONTENT_PROCESS, JobType.CONTENT_REGENERATE, JobType.MEDIA_SLIM, JobType.MEDIA_JOIN, JobType.MEDIA_TRANSCRIBE, JobType.MEDIA_FRAMES])));
  const busy = new Set(rendering.map((row) => row.contentId));
  for (const job of jobs) { const id = (job.payload as any)?.contentId; if (typeof id === "string") busy.add(id); }
  return busy;
}

export async function purgeContentFiles(contentIds: string[], workspaceId: string, userId: string): Promise<PurgeResult[]> {
  const contents = contentIds.length ? await db.select().from(schema.contents)
    .where(and(inArray(schema.contents.id, contentIds), eq(schema.contents.workspaceId, workspaceId), isNull(schema.contents.deletedAt))) : [];
  const byId = new Map(contents.map((content) => [content.id, content]));
  const busy = await busyContents(contents.map((content) => content.id));
  const storage = getStorageProvider();
  const results: PurgeResult[] = [];
  for (const id of contentIds) {
    const content = byId.get(id);
    if (!content) { results.push({ id, ok: false, error: "Konten tidak ditemukan." }); continue; }
    if (busy.has(id)) { results.push({ id, ok: false, error: "Sedang diproses atau dirender. Coba lagi setelah selesai." }); continue; }
    try {
      const outputs = await db.select().from(schema.contentOutputs).where(eq(schema.contentOutputs.contentId, id));
      const assets = await db.select().from(schema.mediaAssets).where(eq(schema.mediaAssets.contentId, id));
      const sources = assets.filter((asset) => asset.role === "source");
      // Video frames stay as rows too: pages and designs name them; Buat ulang makes them again and moves those names over.
      const kept = assets.filter((asset) => asset.role === "source" || asset.role === "frame");
      const previous = (content.mediaPurge || null) as PurgeRecord | null;
      const record: PurgeRecord = {
        // A second Hapus file keeps the first one's list (the outputs are drafts by then).
        outputs: [...new Set([...(previous?.outputs || []), ...outputs.filter((output) => output.status === "rendered" || output.activeRenderId).map((output) => output.id)])],
        // A reel's uploaded music goes for good too.
        lost: assets.filter((asset) => asset.role === "music" || (asset.role === "source" && !refetchFrom(content, asset))).map((asset) => asset.id),
      };

      // Files first: a failure here leaves the record as it was.
      await storage.deletePrefix(`content/${id}`);
      for (const output of outputs) await storage.deletePrefix(`renders/${output.id}`);

      const now = new Date();
      await db.delete(schema.mediaAssets).where(and(eq(schema.mediaAssets.contentId, id), notInArray(schema.mediaAssets.role, ["source", "frame"])));
      if (outputs.length) {
        await db.update(schema.contentOutputs).set({ activeRenderId: null, status: "draft", updatedAt: now }).where(eq(schema.contentOutputs.contentId, id));
      }
      for (const asset of kept) {
        const { browserPreview: _preview, slim: _slim, ...meta } = (asset.metadata || {}) as Record<string, any>;
        await db.update(schema.mediaAssets).set({ sizeBytes: 0, metadata: { ...meta, purged: { at: now.toISOString(), by: userId } } }).where(eq(schema.mediaAssets.id, asset.id));
      }
      await db.update(schema.contents).set({ mediaPurgedAt: now, mediaPurgedBy: userId, mediaPurge: record, updatedAt: now }).where(eq(schema.contents.id, id));
      await contentEngine.logAudit("content.files_purged", "content", id, userId, { outputs: record.outputs, lost: record.lost, sources: sources.length });
      results.push({ id, ok: true, files: assets.length, lost: record.lost.length });
    } catch (cause) {
      console.error(`[media-purge] ${id} failed:`, cause);
      results.push({ id, ok: false, error: "File belum terhapus. Coba lagi." });
    }
  }
  invalidateAssetInventory();
  return results;
}

/** Buat ulang: queue the worker for each content whose files were removed. */
export async function queueRegenerate(contentIds: string[], workspaceId: string, userId: string): Promise<Array<{ id: string; ok: boolean; error?: string; jobId?: string }>> {
  const contents = contentIds.length ? await db.select().from(schema.contents)
    .where(and(inArray(schema.contents.id, contentIds), eq(schema.contents.workspaceId, workspaceId), isNull(schema.contents.deletedAt))) : [];
  const byId = new Map(contents.map((content) => [content.id, content]));
  const busy = await busyContents(contents.map((content) => content.id));
  const results: Array<{ id: string; ok: boolean; error?: string; jobId?: string }> = [];
  for (const id of contentIds) {
    const content = byId.get(id);
    if (!content) { results.push({ id, ok: false, error: "Konten tidak ditemukan." }); continue; }
    if (!content.mediaPurgedAt) { results.push({ id, ok: false, error: "File konten ini masih ada." }); continue; }
    if (busy.has(id)) { results.push({ id, ok: false, error: "Sedang dibuat ulang." }); continue; }
    const job = await contentEngine.enqueueJob(JobType.CONTENT_REGENERATE, { contentId: id, workspaceId, requestedBy: userId });
    await contentEngine.logAudit("content.regenerate_requested", "content", id, userId, { jobId: job.id });
    results.push({ id, ok: true, jobId: job.id });
  }
  return results;
}
