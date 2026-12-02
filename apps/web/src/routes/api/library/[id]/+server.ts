import { json } from "@sveltejs/kit";
import type { RequestHandler } from "./$types";
import { db, schema } from "@mokusocial/database";
import { eq } from "drizzle-orm";
import { requireWorkspace } from "$lib/server/workspace";
import { isSameOrigin } from "$lib/server/users";
import { cleanAssetName, cleanFolder, libraryAssetIn, libraryView, trashLibraryFile } from "$lib/server/asset-library";

/** PATCH { name?, folder? } — Ganti nama, or move the file to another Koleksi (null: none). */
export const PATCH: RequestHandler = async ({ locals, params, request, url }) => {
  const { workspace } = requireWorkspace(locals);
  if (!isSameOrigin(request, url)) return json({ error: "Invalid origin" }, { status: 403 });
  const asset = await libraryAssetIn(workspace.id, params.id);
  const body = await request.json().catch(() => ({}));
  const change = {
    ...(body?.name !== undefined ? { name: cleanAssetName(body.name, asset.name) } : {}),
    ...(body?.folder !== undefined ? { folder: cleanFolder(body.folder) } : {}),
    updatedAt: new Date(),
  };
  await db.update(schema.workspaceAssets).set(change).where(eq(schema.workspaceAssets.id, asset.id));
  return json({ asset: libraryView({ ...asset, ...change }) });
};

/** DELETE — to Tempat sampah (restorable for 30 days). Designs that copied the file keep theirs. */
export const DELETE: RequestHandler = async ({ locals, params, request, url }) => {
  const { workspace, user } = requireWorkspace(locals);
  if (!isSameOrigin(request, url)) return json({ error: "Invalid origin" }, { status: 403 });
  const asset = await libraryAssetIn(workspace.id, params.id);
  await trashLibraryFile(asset, user.id);
  return json({ success: true, id: asset.id });
};
