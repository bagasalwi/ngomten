import { and, eq, inArray, isNull } from "drizzle-orm";
import { db, schema } from "@ngomten/database";
import { busyContents, contentEngine, purgeContentFiles as purge, type PurgeResult } from "@ngomten/content-engine";
import { JobType } from "@ngomten/shared";
import { invalidateAssetInventory } from "$lib/server/asset-inventory";

export { refetchFrom, type PurgeRecord, type PurgeResult } from "@ngomten/content-engine";

/** Hapus file (content-engine/media-purge.ts), and the Aset page's totals counted again. */
export async function purgeContentFiles(contentIds: string[], workspaceId: string, userId: string): Promise<PurgeResult[]> {
  const results = await purge(contentIds, workspaceId, userId);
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
