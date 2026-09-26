import type { PageServerLoad } from "./$types";
import { db, schema } from "@mokusocial/database";
import { getStorageProvider } from "@mokusocial/storage";
import { desc } from "drizzle-orm";

export const load: PageServerLoad = async () => {
  const storedRecords = await db
    .select()
    .from(schema.mediaAssets)
    .orderBy(desc(schema.mediaAssets.createdAt));
  const storage = getStorageProvider();
  const assets = await Promise.all(storedRecords.map(async (asset) => {
    try {
      const sizeBytes = await storage.getSize(asset.storageKey);
      return { ...asset, isStored: true, sizeBytes };
    } catch {
      return { ...asset, isStored: false, sizeBytes: 0 };
    }
  }));
  const storedAssets = assets.filter((asset) => asset.isStored);

  return {
    assets,
    totalStorageCount: storedAssets.length,
    totalStorageBytes: storedAssets.reduce((total, asset) => total + asset.sizeBytes, 0),
    renderedCount: storedAssets.filter((asset) => asset.role === "render").length,
    localCount: storedAssets.filter((asset) => asset.role !== "render").length,
  };
};
