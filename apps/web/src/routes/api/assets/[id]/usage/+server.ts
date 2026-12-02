import { json } from "@sveltejs/kit";
import type { RequestHandler } from "./$types";
import { assetInWorkspace, requireWorkspace } from "$lib/server/workspace";
import { assetUsage } from "$lib/server/asset-library";

/** GET — "Dipakai di": the designs (and pages) of the file's content that use it. */
export const GET: RequestHandler = async ({ locals, params }) => {
  const asset = await assetInWorkspace(params.id, requireWorkspace(locals).workspace.id);
  return json({ contentId: asset.contentId, uses: await assetUsage(asset) });
};
