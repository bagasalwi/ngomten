import { json } from "@sveltejs/kit";
import type { RequestHandler } from "./$types";
import { assetInWorkspace, requireWorkspace } from "$lib/server/workspace";
import { db, schema } from "@mokusocial/database";
import { getStorageProvider } from "@mokusocial/storage";
import { eq } from "drizzle-orm";
import { invalidateAssetInventory } from "$lib/server/asset-inventory";

export const DELETE: RequestHandler = async ({ locals, params }) => {
  const asset = await assetInWorkspace(params.id, requireWorkspace(locals).workspace.id);

  const storage = getStorageProvider();
  await storage.delete(asset.storageKey);
  // The worker's H.264 copy of an HEVC source goes with it.
  const previewKey = (asset.metadata as any)?.browserPreview?.storageKey;
  if (typeof previewKey === "string" && previewKey && previewKey !== asset.storageKey) await storage.delete(previewKey).catch(() => {});
  await db.delete(schema.mediaAssets).where(eq(schema.mediaAssets.id, asset.id));
  invalidateAssetInventory();
  return json({ success: true, id: asset.id });
};
