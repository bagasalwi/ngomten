import { json } from "@sveltejs/kit";
import type { RequestHandler } from "./$types";
import { isSameOrigin } from "$lib/server/users";
import { requireWorkspace } from "$lib/server/workspace";
import { PostInputError, reschedulePost } from "$lib/server/social-posts";

/** New time for a post's targets that still wait { scheduledAt: ISO }. */
export const PATCH: RequestHandler = async ({ locals, params, request, url }) => {
  const { workspace } = requireWorkspace(locals);
  if (!isSameOrigin(request, url)) return json({ error: "Invalid origin" }, { status: 403 });
  const body = await request.json().catch(() => null);
  const scheduledAt = typeof body?.scheduledAt === "string" ? new Date(body.scheduledAt) : null;
  if (!scheduledAt || Number.isNaN(scheduledAt.getTime())) return json({ error: "Waktu jadwal tidak valid." }, { status: 400 });
  try {
    return json({ moved: await reschedulePost(params.id, workspace.id, scheduledAt) });
  } catch (error) {
    if (error instanceof PostInputError) return json({ error: error.message }, { status: 400 });
    throw error;
  }
};
