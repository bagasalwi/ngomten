import { json } from "@sveltejs/kit";
import type { RequestHandler } from "./$types";
import { isSameOrigin } from "$lib/server/users";
import { requireWorkspace } from "$lib/server/workspace";
import { PostInputError } from "$lib/server/social-posts";
import { StoryLockedError, updateTargetStory } from "$lib/server/social-story";

/** Ubah Story: { shareToStory: boolean, story?: StorySettings } for a scheduled Instagram or Facebook post's target. */
export const PATCH: RequestHandler = async ({ locals, params, request, url }) => {
  const { workspace } = requireWorkspace(locals);
  if (!isSameOrigin(request, url)) return json({ error: "Invalid origin" }, { status: 403 });
  const body = await request.json().catch(() => null);
  if (!body || typeof body !== "object" || typeof body.shareToStory !== "boolean") return json({ error: "shareToStory harus true atau false." }, { status: 400 });
  try {
    return json(await updateTargetStory({ postId: params.id, targetId: params.targetId, workspaceId: workspace.id, shareToStory: body.shareToStory, story: body.story }));
  } catch (error) {
    if (error instanceof StoryLockedError) return json({ error: error.message }, { status: 409 });
    if (error instanceof PostInputError) return json({ error: error.message }, { status: 400 });
    throw error;
  }
};
