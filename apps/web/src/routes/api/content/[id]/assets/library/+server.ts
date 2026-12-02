import { json } from "@sveltejs/kit";
import type { RequestHandler } from "./$types";
import { contentInWorkspace, requireWorkspace } from "$lib/server/workspace";
import { isSameOrigin } from "$lib/server/users";
import { copyLibraryToContent, libraryAssetIn } from "$lib/server/asset-library";

/**
 * POST { libraryAssetId } — a Pustaka picture joins the content's images (role "source") as a
 * copy, the way an upload does. The same file twice answers the asset already there.
 */
export const POST: RequestHandler = async ({ params, request, locals, url }) => {
  const { workspace, user } = requireWorkspace(locals);
  if (!isSameOrigin(request, url)) return json({ error: "Invalid origin" }, { status: 403 });
  const content = await contentInWorkspace(params.id, workspace.id);
  const body = await request.json().catch(() => ({}));
  const libraryAsset = await libraryAssetIn(workspace.id, String(body?.libraryAssetId || ""));
  const result = await copyLibraryToContent(libraryAsset, content.id, user.id);
  return json(result, { status: result.reused ? 200 : 201 });
};
