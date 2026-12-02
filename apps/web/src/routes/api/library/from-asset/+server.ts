import { json } from "@sveltejs/kit";
import type { RequestHandler } from "./$types";
import { assetInWorkspace, requireWorkspace } from "$lib/server/workspace";
import { isSameOrigin } from "$lib/server/users";
import { cleanFolder, libraryView, saveAssetToLibrary } from "$lib/server/asset-library";

/** POST { assetId, folder? } — "Simpan ke Pustaka": a content's image or video also becomes a Pustaka file. */
export const POST: RequestHandler = async ({ locals, request, url }) => {
  const { workspace, user } = requireWorkspace(locals);
  if (!isSameOrigin(request, url)) return json({ error: "Invalid origin" }, { status: 403 });
  const body = await request.json().catch(() => ({}));
  const asset = await assetInWorkspace(String(body?.assetId || ""), workspace.id);
  const result = await saveAssetToLibrary(asset, workspace.id, user.id, cleanFolder(body?.folder));
  return json({ asset: libraryView(result.asset), reused: result.reused }, { status: result.reused ? 200 : 201 });
};
