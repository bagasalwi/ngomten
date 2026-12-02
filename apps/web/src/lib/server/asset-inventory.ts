import { db, schema } from "@mokusocial/database";
import { and, asc, eq, gt, inArray, sql } from "drizzle-orm";
import { getStorageProvider, LocalStorageProvider } from "@mokusocial/storage";
import { isRenderedRole } from "../asset-roles";

const INVENTORY_TTL_MS = 60_000;
const SCAN_BATCH_SIZE = 200;
const STAT_CONCURRENCY = 4;

type InventoryRecord = { id: string; role: string; storageKey: string; createdAt?: Date; sizeBytes?: number | null };
type FileSizer = { getSize(key: string): Promise<number> };

/** Four filesystem/S3 operations at a time, including the visible page. */
export async function inspectAssets<T extends { storageKey: string }>(records: T[], storage: FileSizer) {
  const result = new Array<T & { isStored: boolean; sizeBytes: number }>(records.length);
  let next = 0;
  await Promise.all(Array.from({ length: Math.min(STAT_CONCURRENCY, records.length) }, async () => {
    while (next < records.length) {
      const index = next++;
      const asset = records[index];
      try {
        result[index] = { ...asset, isStored: true, sizeBytes: await storage.getSize(asset.storageKey) };
      } catch {
        result[index] = { ...asset, isStored: false, sizeBytes: 0 };
      }
    }
  }));
  return result;
}

export async function scanAssetInventory(
  readBatch: (after: string | undefined, limit: number) => Promise<InventoryRecord[]>,
  storage: FileSizer,
  /** Told the sizes that differ from the ones on record, so lists can sort by size (0047). */
  saveSizes?: (sizes: Array<{ id: string; sizeBytes: number }>) => Promise<unknown>,
) {
  const totals = { totalAssetCount: 0, totalStorageCount: 0, totalStorageBytes: 0, renderedCount: 0, renderedAssetCount: 0, localCount: 0 };
  const missing: Array<{ id: string; createdAt?: Date }> = [];
  let after: string | undefined;
  while (true) {
    const batch = await readBatch(after, SCAN_BATCH_SIZE);
    if (!batch.length) break;
    const inspected = await inspectAssets(batch, storage);
    const changed = inspected.filter((asset, index) => asset.isStored && batch[index].sizeBytes !== asset.sizeBytes).map((asset) => ({ id: asset.id, sizeBytes: asset.sizeBytes }));
    if (saveSizes && changed.length) await saveSizes(changed).catch(() => undefined);
    for (const asset of inspected) {
      totals.totalAssetCount++;
      if (isRenderedRole(asset.role)) totals.renderedAssetCount++;
      if (asset.isStored) {
        totals.totalStorageCount++;
        totals.totalStorageBytes += asset.sizeBytes;
        if (isRenderedRole(asset.role)) totals.renderedCount++;
        else totals.localCount++;
      } else missing.push({ id: asset.id, createdAt: asset.createdAt });
    }
    after = batch[batch.length - 1].id;
  }
  // Cache only missing IDs; full asset rows and file stats are never retained.
  missing.sort((a, b) => (b.createdAt?.getTime() || 0) - (a.createdAt?.getTime() || 0) || (a.id < b.id ? 1 : a.id > b.id ? -1 : 0));
  return { ...totals, missingIds: missing.map(asset => asset.id) };
}

/** Per-process TTL and single flight prevent concurrent page visits repeating a scan. */
export function createInventoryCache<T>(load: () => Promise<T>, ttl = INVENTORY_TTL_MS, now = Date.now) {
  let cached: { value: T; expires: number } | undefined;
  let pending: Promise<T> | undefined;
  let generation = 0;
  return {
    get(): Promise<T> {
      if (cached && now() < cached.expires) return Promise.resolve(cached.value);
      if (pending) return pending;
      const startedGeneration = generation;
      const current = load().then(value => {
        if (generation === startedGeneration) cached = { value, expires: now() + ttl };
        return value;
      }).finally(() => { if (pending === current) pending = undefined; });
      pending = current;
      return current;
    },
    invalidate() { generation++; cached = undefined; pending = undefined; },
  };
}

/** Assets belong to their content's workspace; the inventory is scanned and cached per workspace. */
function workspaceInventory(workspaceId: string) {
  return createInventoryCache(() => scanAssetInventory(
    (after, limit) => db.select({ id: schema.mediaAssets.id, role: schema.mediaAssets.role, storageKey: schema.mediaAssets.storageKey, createdAt: schema.mediaAssets.createdAt, sizeBytes: schema.mediaAssets.sizeBytes })
      .from(schema.mediaAssets)
      .innerJoin(schema.contents, eq(schema.contents.id, schema.mediaAssets.contentId))
      .where(and(eq(schema.contents.workspaceId, workspaceId), after === undefined ? undefined : gt(schema.mediaAssets.id, after)))
      .orderBy(asc(schema.mediaAssets.id)).limit(limit),
    getStorageProvider(),
    saveAssetSizes,
  ));
}

/** One statement per scanned batch: each asset's size as the storage reports it. */
async function saveAssetSizes(sizes: Array<{ id: string; sizeBytes: number }>) {
  if (!sizes.length) return;
  const cases = sql.join(sizes.map((size) => sql`when ${size.id} then ${size.sizeBytes}`), sql` `);
  await db.update(schema.mediaAssets).set({ sizeBytes: sql`case ${schema.mediaAssets.id} ${cases} end` }).where(inArray(schema.mediaAssets.id, sizes.map((size) => size.id)));
}
const assetInventories = new Map<string, ReturnType<typeof workspaceInventory>>();
const renderedInventory = createInventoryCache(async () => {
  const storage = getStorageProvider();
  if (!(storage instanceof LocalStorageProvider)) return { renderedFileCount: 0, renderedFileBytes: 0, canDeleteRendered: false };
  const files = await storage.listRenderedFiles();
  return { renderedFileCount: files.length, renderedFileBytes: files.reduce((sum, file) => sum + file.size, 0), canDeleteRendered: true };
});

export function getAssetInventory(workspaceId: string) {
  let inventory = assetInventories.get(workspaceId);
  if (!inventory) assetInventories.set(workspaceId, (inventory = workspaceInventory(workspaceId)));
  return inventory.get();
}
/** Rendered files on local disk, across all workspaces (the App Admin's storage cleanup). */
export const getRenderedInventory = () => renderedInventory.get();
export function invalidateAssetInventory() {
  for (const inventory of assetInventories.values()) inventory.invalidate();
  renderedInventory.invalidate();
}
