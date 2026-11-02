import { json } from "@sveltejs/kit";
import type { RequestHandler } from "./$types";
import { isSourceMonitorsPaused, setSourceMonitorsPaused } from "@mokusocial/database";
import { nextPollForAllWorkspaces } from "@mokusocial/content-engine";
import { requireWorkspaceAdmin } from "$lib/server/workspace";
import { isSameOrigin } from "$lib/server/users";
import { requestSourceMonitorPoll } from "$lib/server/source-monitors";

/** GET — the workspace's "Sumber otomatis" switch. */
export const GET: RequestHandler = async ({ locals }) => {
  const { workspace } = requireWorkspaceAdmin(locals);
  return json({ paused: await isSourceMonitorsPaused(workspace.id) });
};

/**
 * PUT { paused } — off: none of the workspace's monitors is checked (each keeps its own Jeda state);
 * on: they run at their next due time, and the poll is queued again if needed.
 */
export const PUT: RequestHandler = async ({ locals, request, url }) => {
  const { workspace } = requireWorkspaceAdmin(locals);
  if (!isSameOrigin(request, url)) return json({ error: "Invalid origin" }, { status: 403 });
  const body = await request.json().catch(() => ({}));
  if (typeof body?.paused !== "boolean") return json({ error: "paused harus true atau false." }, { status: 400 });
  const paused = await setSourceMonitorsPaused(workspace.id, body.paused);
  if (!paused) {
    const next = await nextPollForAllWorkspaces(new Date()).catch(() => null);
    if (next) await requestSourceMonitorPoll(next).catch((error) => console.warn("[sources] Unable to queue source monitor poll:", error));
  }
  return json({ paused });
};
