import { json } from "@sveltejs/kit";
import type { RequestHandler } from "./$types";
import { requireWorkspace } from "$lib/server/workspace";
import { actorOf } from "$lib/server/actor";
import { isSameOrigin } from "$lib/server/users";
import { queueRegenerate } from "$lib/server/media-purge";
import { idsFromBody } from "../ids";

/**
 * Buat ulang. POST { ids } or { query } — contents whose files were removed are fetched again from
 * their links and rendered again (worker job content.regenerate, one per content). Answers
 * { results: [{ id, ok, jobId, error }], ok, failed, more }.
 */
export const POST: RequestHandler = async ({ locals, request, url }) => {
  const { workspace } = requireWorkspace(locals);
  if (!isSameOrigin(request, url) && !locals.apiToken) return json({ error: "Invalid origin" }, { status: 403 });
  const { ids, more } = await idsFromBody(await request.json().catch(() => null), workspace.id);
  const results = await queueRegenerate(ids, workspace.id, actorOf(locals).userId);
  return json({ results, ok: results.filter((row) => row.ok).length, failed: results.filter((row) => !row.ok).length, more });
};
