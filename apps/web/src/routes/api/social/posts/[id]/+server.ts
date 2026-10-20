import { error, json } from "@sveltejs/kit";
import type { RequestHandler } from "./$types";
import { requireWorkspace } from "$lib/server/workspace";
import { listPosts } from "$lib/server/social-posts";

export const GET: RequestHandler = async ({ locals, params }) => {
  const { workspace } = requireWorkspace(locals);
  const [post] = await listPosts(workspace.id, 1, params.id);
  if (!post) throw error(404, { error: "NotFound", message: "Post tidak ditemukan." } as App.Error);
  return json({ post });
};
