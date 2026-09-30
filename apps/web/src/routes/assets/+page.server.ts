import type { PageServerLoad } from "./$types";
import { db, schema } from "@mokusocial/database";
import { getStorageProvider, LocalStorageProvider } from "@mokusocial/storage";
import { desc } from "drizzle-orm";

export const load: PageServerLoad = async ({ locals }) => {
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
  const isAdmin = (locals as any).user?.role === "admin";
  let renderedFileCount = 0;
  let renderedFileBytes = 0;
  let canDeleteRendered = false;

  if (isAdmin && storage instanceof LocalStorageProvider) {
    try {
      const renderedFiles = await storage.listRenderedFiles();
      renderedFileCount = renderedFiles.length;
      renderedFileBytes = renderedFiles.reduce((total, file) => total + file.size, 0);
      canDeleteRendered = true;
    } catch (error) {
      console.error("Unable to scan rendered files for assets page", error);
      canDeleteRendered = false;
    }
  }

  return {
    assets,
    totalStorageCount: storedAssets.length,
    totalStorageBytes: storedAssets.reduce((total, asset) => total + asset.sizeBytes, 0),
    renderedCount: storedAssets.filter((asset) => asset.role === "render").length,
    renderedAssetCount: storedRecords.filter((asset) => asset.role === "render").length,
    localCount: storedAssets.filter((asset) => asset.role !== "render").length,
    renderedFileCount,
    renderedFileBytes,
    canDeleteRendered,
  };
};
