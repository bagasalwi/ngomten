import { json } from "@sveltejs/kit";
import type { RequestHandler } from "./$types";
import { isSameOrigin } from "$lib/server/users";
import { requireWorkspaceAdmin } from "$lib/server/workspace";
import { requestWeeklyReleaseNow } from "$lib/server/weekly-releases";

/** "Buat sekarang": queue this week's draft for the worker (202), or say why not (409 with the draft). */
export const POST: RequestHandler = async ({ locals, request, url }) => {
  const { workspace } = requireWorkspaceAdmin(locals);
  if (!isSameOrigin(request, url)) return json({ error: "Invalid origin" }, { status: 403 });
  const requestedAt = new Date();
  const result = await requestWeeklyReleaseNow(workspace.id, undefined, requestedAt);
  if (!result.queued) return json({ error: result.error, ...("contentId" in result && result.contentId ? { contentId: result.contentId } : {}) }, { status: result.status });
  // The page watches the week's run until it changes after this moment.
  return json({ queued: true, weekKey: result.weekKey, requestedAt: requestedAt.toISOString() }, { status: 202 });
};
