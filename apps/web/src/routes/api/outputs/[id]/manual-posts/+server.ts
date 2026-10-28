import { error, json } from "@sveltejs/kit";
import type { RequestHandler } from "./$types";
import { outputInWorkspace, requireWorkspace } from "$lib/server/workspace";
import { contentPublicationRows, markPosted, parseManualPost, removeManualPost } from "$lib/server/manual-posts";

/**
 * "Tandai sudah diposting": record that this output went live on Instagram and/or TikTok after
 * it was posted by hand (any member). Answers with the content's publications, as the content
 * page holds them.
 */
export const POST: RequestHandler = async ({ params, locals, request }) => {
  const { user, workspace } = requireWorkspace(locals);
  const output = await outputInWorkspace(params.id, workspace.id);
  const parsed = parseManualPost(await request.json().catch(() => null));
  if ("error" in parsed) return json({ error: parsed.error }, { status: 400 });
  const result = await markPosted({ workspaceId: workspace.id, userId: user.id, output, input: parsed.input });
  return json({ ...result, publications: await contentPublicationRows(output.contentId) });
};

/** Removes a manual mark (`?publication=<id>`); posts sent from Mokusocial stay. */
export const DELETE: RequestHandler = async ({ params, locals, url }) => {
  const { user, workspace } = requireWorkspace(locals);
  const output = await outputInWorkspace(params.id, workspace.id);
  const publicationId = url.searchParams.get("publication") || "";
  if (!publicationId || !(await removeManualPost({ workspaceId: workspace.id, userId: user.id, output, publicationId }))) {
    throw error(404, "Tanda ini sudah tidak ada.");
  }
  return json({ publications: await contentPublicationRows(output.contentId) });
};
