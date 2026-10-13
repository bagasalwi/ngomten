import { json } from "@sveltejs/kit";
import type { RequestHandler } from "./$types";
import { assetInWorkspace, requireWorkspace } from "$lib/server/workspace";
import { db, schema } from "@mokusocial/database";
import { getStorageProvider } from "@mokusocial/storage";
import { eq } from "drizzle-orm";
import { invalidateAssetInventory } from "$lib/server/asset-inventory";

export const DELETE: RequestHandler = async ({ locals, params }) => {
  const asset = await assetInWorkspace(params.id, requireWorkspace(locals).workspace.id);

  await getStorageProvider().delete(asset.storageKey);
  await db.delete(schema.mediaAssets).where(eq(schema.mediaAssets.id, asset.id));
  invalidateAssetInventory();
  return json({ success: true, id: asset.id });
};
