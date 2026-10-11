import { error, json } from "@sveltejs/kit";
import type { RequestHandler } from "./$types";
import { db, schema } from "@mokusocial/database";
import { getStorageProvider } from "@mokusocial/storage";
import { eq } from "drizzle-orm";
import { invalidateAssetInventory } from "$lib/server/asset-inventory";

export const DELETE: RequestHandler = async ({ locals, params }) => {
  const currentUser = (locals as any).user;
  if (!currentUser?.id) throw error(401, "Unauthorized");

  const [asset] = await db.select().from(schema.mediaAssets).where(eq(schema.mediaAssets.id, params.id)).limit(1);
  if (!asset) throw error(404, "Asset not found");

  await getStorageProvider().delete(asset.storageKey);
  await db.delete(schema.mediaAssets).where(eq(schema.mediaAssets.id, asset.id));
  invalidateAssetInventory();
  return json({ success: true, id: asset.id });
};
