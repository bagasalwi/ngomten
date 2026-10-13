import { json } from "@sveltejs/kit";
import type { RequestHandler } from "./$types";
import { and, eq, inArray } from "drizzle-orm";
import { db, schema } from "@mokusocial/database";
import { ACTIVE_RENDER_STATUSES, expireStaleClientRenders } from "@mokusocial/content-engine";
import { getStorageProvider, LocalStorageProvider } from "@mokusocial/storage";
import { requireAdmin } from "$lib/server/auth";
import { isSameOrigin } from "$lib/server/users";
import { invalidateAssetInventory } from "$lib/server/asset-inventory";
import { isRenderedRole, RENDERED_ASSET_ROLES } from "$lib/asset-roles";

function authError(error: unknown) {
  return error instanceof Error && error.message === "FORBIDDEN"
    ? json({ error: "Forbidden" }, { status: 403 })
    : json({ error: "Unauthorized" }, { status: 401 });
}

function errorMessage(error: unknown): string {
  return error instanceof Error ? error.message : "Deletion failed";
}

function isRenderedStorageKey(storageKey: string): boolean {
  return storageKey.startsWith("renders/")
    || /^content\/[^/]+\/outputs\/[^/]+\/(carousel|video)\//.test(storageKey);
}

export const DELETE: RequestHandler = async ({ locals, request, url }) => {
  try {
    await requireAdmin((locals as any).user || null);
  } catch (error) {
    return authError(error);
  }

  if (!isSameOrigin(request, url)) return json({ error: "Invalid origin" }, { status: 403 });

  const storage = getStorageProvider();
  if (!(storage instanceof LocalStorageProvider)) {
    return json({ error: "Bulk render cleanup requires local storage" }, { status: 409 });
  }

  // Browser renders abandoned mid-way (tab closed) never finish on their own; end those first.
  await expireStaleClientRenders().catch((error) => console.error("Unable to expire stale renders", error));
  const activeRenders = await db
    .select({ id: schema.renders.id })
    .from(schema.renders)
    .where(inArray(schema.renders.status, [...ACTIVE_RENDER_STATUSES]));
  if (activeRenders.length) {
    return json({ error: `Masih ada ${activeRenders.length} render yang sedang berjalan. Coba lagi setelah selesai.` }, { status: 409 });
  }

  let renderedFiles;
  try {
    renderedFiles = await storage.listRenderedFiles();
  } catch (error) {
    console.error("Unable to scan rendered files", error);
    return json({ error: "Unable to scan local rendered files" }, { status: 500 });
  }

  const assets = await db.select({ id: schema.mediaAssets.id, role: schema.mediaAssets.role, storageKey: schema.mediaAssets.storageKey })
    .from(schema.mediaAssets);
  const renderAssets = assets.filter((asset) => isRenderedRole(asset.role));
  const renderAssetsByKey = new Map<string, string[]>();
  const nonRenderKeys = new Set<string>();

  for (const asset of assets) {
    if (!isRenderedRole(asset.role)) {
      nonRenderKeys.add(asset.storageKey);
      continue;
    }
    const ids = renderAssetsByKey.get(asset.storageKey) || [];
    ids.push(asset.id);
    renderAssetsByKey.set(asset.storageKey, ids);
  }

  const fileSizes = new Map(renderedFiles.map((file) => [file.storageKey, file.size]));
  const storageKeys = new Set([...fileSizes.keys(), ...renderAssetsByKey.keys()]);
  const deletedAssetIds: string[] = [];
  const failures: Array<{ storageKey: string; error: string }> = [];
  let deletedFileCount = 0;
  let deletedBytes = 0;

  for (const storageKey of storageKeys) {
    if (!isRenderedStorageKey(storageKey)) {
      failures.push({ storageKey, error: "Storage key is outside rendered output folders" });
      continue;
    }
    if (nonRenderKeys.has(storageKey)) {
      failures.push({ storageKey, error: "File is also referenced by a non-render asset" });
      continue;
    }

    let existed = fileSizes.has(storageKey);
    let size = fileSizes.get(storageKey) || 0;
    try {
      if (!existed) {
        existed = await storage.exists(storageKey);
        if (existed) size = await storage.getSize(storageKey);
      }
      await storage.delete(storageKey);
    } catch (error) {
      failures.push({ storageKey, error: errorMessage(error) });
      continue;
    }

    if (existed) {
      deletedFileCount += 1;
      deletedBytes += size;
    }

    const assetIds = renderAssetsByKey.get(storageKey) || [];
    if (assetIds.length === 0) continue;

    try {
      await db.delete(schema.mediaAssets).where(and(
        inArray(schema.mediaAssets.role, [...RENDERED_ASSET_ROLES]),
        inArray(schema.mediaAssets.id, assetIds),
      ));
      deletedAssetIds.push(...assetIds);
    } catch (error) {
      failures.push({ storageKey, error: `File deleted but asset records could not be removed: ${errorMessage(error)}` });
    }
  }

  invalidateAssetInventory();
  return json({
    success: failures.length === 0,
    deletedFileCount,
    deletedBytes,
    deletedAssetCount: deletedAssetIds.length,
    deletedAssetIds,
    failedCount: failures.length,
    failures,
  });
};
