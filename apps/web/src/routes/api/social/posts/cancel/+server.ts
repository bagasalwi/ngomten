import { json } from "@sveltejs/kit";
import type { RequestHandler } from "./$types";
import { isSameOrigin } from "$lib/server/users";
import { requireWorkspace } from "$lib/server/workspace";
import { buildPostListQueries } from "$lib/server/post-list";
import { giveUpPosts } from "$lib/server/social-posts";

/** So many posts in one go; what is left is still in the list. */
const MOST = 500;

/**
 * Batalkan for everything under "Perlu dicek" (POST { q? }: as searched there). Only what did not go
 * out is cancelled; a post that is live on another platform stays live. `restorable` is for Urungkan.
 */
export const POST: RequestHandler = async ({ locals, request, url }) => {
  const { workspace } = requireWorkspace(locals);
  if (!isSameOrigin(request, url)) return json({ error: "Invalid origin" }, { status: 403 });
  const body = await request.json().catch(() => ({}));
  const posts = await buildPostListQueries({ workspaceId: workspace.id, view: "trouble", q: typeof body?.q === "string" ? body.q : "", limit: MOST }).ids;
  return json({ posts: posts.length, restorable: await giveUpPosts(workspace.id, posts.map((post) => post.id)) });
};
