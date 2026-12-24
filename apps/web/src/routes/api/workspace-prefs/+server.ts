import { error, json } from "@sveltejs/kit";
import type { RequestHandler } from "./$types";
import { requireWorkspace, requireWorkspaceAdmin } from "$lib/server/workspace";
import { saveWorkspacePrefs, workspacePrefs } from "$lib/server/workspace-prefs";

/** The active workspace's preferences (any member may read them). */
export const GET: RequestHandler = async ({ locals }) => json({ prefs: await workspacePrefs(requireWorkspace(locals).workspace.id) });

/** PATCH { primaryActionAfterRender?: "download" | "publish", firstCaption?: "auto" | "choose", learnFromEdits?: boolean, storyDefaults?: StoryDefaults,
 * afterPublish?: { deleteFiles?: boolean, archive?: boolean, delayDays?: 0 | 1 | 3 | 7 } } — workspace admins. */
export const PATCH: RequestHandler = async ({ locals, request }) => {
  const { workspace } = requireWorkspaceAdmin(locals);
  const body = await request.json().catch(() => null);
  if (!body || typeof body !== "object" || Array.isArray(body)) throw error(400, "Body harus berupa objek.");
  const result = await saveWorkspacePrefs(workspace.id, body);
  if ("error" in result) throw error(400, result.error);
  return json(result);
};
