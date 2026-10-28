import { json } from "@sveltejs/kit";
import type { RequestHandler } from "./$types";
import { isSameOrigin } from "$lib/server/users";
import { requireWorkspaceAdmin } from "$lib/server/workspace";
import { saveWeeklyReleaseSettings, weeklyReleaseOverview } from "$lib/server/weekly-releases";

/** Rilis minggu ini: the workspace's settings, its next run and its latest weeks. */
export const GET: RequestHandler = async ({ locals }) => {
  const { workspace } = requireWorkspaceAdmin(locals);
  return json(await weeklyReleaseOverview(workspace.id), { headers: { "Cache-Control": "no-store" } });
};

/** Workspace admins save on/off, template, number of anime, title language, weekday and time. */
export const PUT: RequestHandler = async ({ locals, request, url }) => {
  const { user, workspace } = requireWorkspaceAdmin(locals);
  if (!isSameOrigin(request, url)) return json({ error: "Invalid origin" }, { status: 403 });
  const body = await request.json().catch(() => null);
  const result = await saveWeeklyReleaseSettings(workspace.id, body?.settings ?? body, user.id);
  if ("error" in result) return json({ error: result.error }, { status: 400 });
  return json(await weeklyReleaseOverview(workspace.id));
};
