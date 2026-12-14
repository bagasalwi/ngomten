import { error } from "@sveltejs/kit";
import { contentIdsMatching, parseListFilters } from "$lib/server/content-list";

const IDS_MAX = 500;
const QUERY_MAX = 1000;

/** { ids: [...] } (at most 500) or { query: "downloaded=yes" } (what a Konten filter lists, at most 1000). */
export async function idsFromBody(body: any, workspaceId: string): Promise<{ ids: string[]; more: boolean }> {
  if (typeof body?.query === "string") {
    const filters = parseListFilters(new URLSearchParams(body.query.replace(/^\?/, "")), workspaceId);
    if (filters.error) throw error(400, filters.error);
    return contentIdsMatching({ ...filters.query, trash: false }, QUERY_MAX);
  }
  if (Array.isArray(body?.ids)) {
    const ids = [...new Set((body.ids as unknown[]).filter((id): id is string => typeof id === "string" && Boolean(id)))];
    if (!ids.length) throw error(400, "Pilih konten dulu.");
    if (ids.length > IDS_MAX) throw error(400, `Maksimal ${IDS_MAX} konten sekali kirim.`);
    return { ids, more: false };
  }
  throw error(400, 'Kirim { ids: [...] } atau { query: "downloaded=yes" }.');
}
