import { json } from "@sveltejs/kit";
import type { RequestHandler } from "./$types";
import { assetInWorkspace, requireWorkspace } from "$lib/server/workspace";
import { isSameOrigin } from "$lib/server/users";
import { db, schema } from "@mokusocial/database";
import { eq } from "drizzle-orm";
import { isRenderedRole } from "$lib/asset-roles";
import { assetUsage, cleanAssetName, trashContentFile } from "$lib/server/asset-library";

/** PATCH { name } — Ganti nama (the name shown in lists and used for downloads; the file stays). */
export const PATCH: RequestHandler = async ({ locals, params, request, url }) => {
  const { workspace } = requireWorkspace(locals);
  if (!isSameOrigin(request, url)) return json({ error: "Invalid origin" }, { status: 403 });
  const asset = await assetInWorkspace(params.id, workspace.id);
  const body = await request.json().catch(() => ({}));
  const name = cleanAssetName(body?.name, asset.originalFilename || asset.id);
  await db.update(schema.mediaAssets).set({ originalFilename: name }).where(eq(schema.mediaAssets.id, asset.id));
  return json({ id: asset.id, name });
};

/**
 * DELETE — to Tempat sampah (restorable for 30 days). A source file a design still uses answers
 * 409 { error, uses } unless `?force=1`.
 */
export const DELETE: RequestHandler = async ({ locals, params, request, url }) => {
  const { workspace, user } = requireWorkspace(locals);
  if (!isSameOrigin(request, url)) return json({ error: "Invalid origin" }, { status: 403 });
  const asset = await assetInWorkspace(params.id, workspace.id);
  if (!isRenderedRole(asset.role) && url.searchParams.get("force") !== "1") {
    const uses = await assetUsage(asset);
    if (uses.length) return json({ error: "File ini masih dipakai desain.", uses }, { status: 409 });
  }
  await trashContentFile(asset, workspace.id, user.id);
  return json({ success: true, id: asset.id });
};
