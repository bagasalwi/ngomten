import { error, json } from "@sveltejs/kit";
import type { RequestHandler } from "./$types";
import { requireWorkspace } from "$lib/server/workspace";
import { actorOf } from "$lib/server/actor";
import { contentIdsMatching, parseListFilters } from "$lib/server/content-list";
import { markDownloaded } from "$lib/server/content-downloads";

const IDS_MAX = 500;
const QUERY_MAX = 1000;

/**
 * Tandai sudah di-download. POST { ids: [...] } (at most 500), or { query: "downloaded=ready&date=7d" }
 * for everything a Konten filter lists (at most 1000; `more` says others are left), with an
 * optional `note`. Each rendered output gets a "manual" download; contents already downloaded or
 * with nothing rendered are skipped. Answers { marked, skipped, downloadIds, more } — downloadIds
 * go to POST /api/content/downloads/unmark to undo it.
 */
export const POST: RequestHandler = async ({ locals, request }) => {
  const { workspace } = requireWorkspace(locals);
  const body = await request.json().catch(() => null);
  let ids: string[] = [];
  let more = false;
  if (typeof body?.query === "string") {
    const filters = parseListFilters(new URLSearchParams(body.query.replace(/^\?/, "")), workspace.id);
    if (filters.error) throw error(400, filters.error);
    ({ ids, more } = await contentIdsMatching({ ...filters.query, trash: false }, QUERY_MAX));
  } else if (Array.isArray(body?.ids)) {
    ids = [...new Set((body.ids as unknown[]).filter((id): id is string => typeof id === "string" && Boolean(id)))];
    if (ids.length > IDS_MAX) throw error(400, `Maksimal ${IDS_MAX} konten sekali kirim.`);
  } else {
    throw error(400, 'Kirim { ids: [...] } atau { query: "downloaded=ready" }.');
  }
  if (body?.note !== undefined && body.note !== null && typeof body.note !== "string") throw error(400, "note harus teks.");
  const result = await markDownloaded({ workspaceId: workspace.id, contentIds: ids, actor: actorOf(locals), note: body?.note });
  return json({ ...result, downloadIds: result.marked.flatMap((row) => row.downloadIds), more });
};
