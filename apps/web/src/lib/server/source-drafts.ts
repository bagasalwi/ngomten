import { contentEngine, markSourceDraftCreated, sourceDraftsInWorkspace } from "@mokusocial/content-engine";
import { itemToContentRequest } from "@mokusocial/source-adapters";

export const MAX_DRAFTS_PER_REQUEST = 10;

export interface DraftToContentResult { id: string; contentId?: string; created?: boolean; error?: string }

/**
 * Draft sumber items become content as a feed source would make them (a link that imports like
 * "Dari link", or text from the title and summary), created by the person who picked them. The
 * content is processed (and its caption written) like any new content. Per-source outputs are
 * not applied here: the person picks a template in the editor (or with Bedah).
 */
export async function draftsToContent(ids: string[], workspaceId: string, userId: string): Promise<DraftToContentResult[]> {
  const rows = await sourceDraftsInWorkspace(ids.slice(0, MAX_DRAFTS_PER_REQUEST), workspaceId);
  const results: DraftToContentResult[] = [];
  for (const id of ids.slice(0, MAX_DRAFTS_PER_REQUEST)) {
    const row = rows.find(({ item }) => item.id === id);
    if (!row) { results.push({ id, error: "Draft tidak ditemukan." }); continue; }
    const { item, monitor } = row;
    if (item.contentId && (item.status === "created" || item.status === "existing")) { results.push({ id, contentId: item.contentId, created: false }); continue; }
    try {
      const request = itemToContentRequest(monitor.kind, {
        key: item.itemKey, url: item.url ?? undefined, title: item.title || item.url || "Tanpa judul",
        summary: item.summary ?? undefined, publishedAt: item.publishedAt ?? undefined,
      }, monitor.options as Record<string, any>);
      const result = await contentEngine.createFromSource({ ...request, workspaceId, createdBy: userId });
      await markSourceDraftCreated(item.id, result.content.id);
      results.push({ id, contentId: result.content.id, created: result.created });
    } catch (error) {
      results.push({ id, error: (error instanceof Error ? error.message : String(error)).slice(0, 300) || "Konten gagal dibuat." });
    }
  }
  return results;
}
