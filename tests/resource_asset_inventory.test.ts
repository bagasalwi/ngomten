import { describe, expect, it } from "bun:test";
// This helper reads through injected boundaries; no connection or data writes.
import * as inventory from "../apps/web/src/lib/server/asset-inventory";

const records = Array.from({length: 19}, (_,index) => ({id:String(index).padStart(2,"0"),storageKey:String(index),role:index % 2 ? "source" : "render"}));

describe("bounded asset inventory", () => {
  it("counts the whole inventory in batches with bounded stat concurrency and missing files", async () => {
    expect(typeof inventory.scanAssetInventory).toBe("function");
    let active = 0;
    let maxActive = 0;
    const visited: string[] = [];
    const result = await inventory.scanAssetInventory(async (after, limit) => {
      expect(limit).toBeLessThanOrEqual(200);
      return records.filter(row => after === undefined || row.id > after).slice(0,4);
    }, { async getSize(key: string) {
      active++;
      maxActive = Math.max(active,maxActive);
      await new Promise(resolve => setTimeout(resolve,1));
      active--;
      visited.push(key);
      if (key === "2" || key === "5") throw new Error("ENOENT");
      return 10;
    }});
    expect(visited.sort()).toEqual(records.map(row => row.storageKey).sort());
    expect(maxActive).toBeLessThanOrEqual(4);
    expect(result).toEqual({totalAssetCount:19,totalStorageCount:17,totalStorageBytes:170,renderedCount:9,renderedAssetCount:10,localCount:8,missingIds:["05","02"]});
  });
  it("coalesces concurrent refreshes, expires, invalidates and retries errors", async () => {
    expect(typeof inventory.createInventoryCache).toBe("function");
    let calls = 0;
    let now = 0;
    let shouldFail = false;
    const cache = inventory.createInventoryCache(async () => {
      calls++;
      await Promise.resolve();
      if (shouldFail) throw new Error("scan failed");
      return calls;
    },60,() => now);
    expect(await Promise.all([cache.get(),cache.get()])).toEqual([1,1]);
    now = 59;
    expect(await cache.get()).toBe(1);
    now = 60;
    expect(await cache.get()).toBe(2);
    cache.invalidate();
    expect(await cache.get()).toBe(3);
    cache.invalidate();
    shouldFail = true;
    await expect(cache.get()).rejects.toThrow("scan failed");
    shouldFail = false;
    expect(await cache.get()).toBe(5);
  });
  it("does not resurrect a stale in-flight snapshot after invalidation", async () => {
    expect(typeof inventory.createInventoryCache).toBe("function");
    let resolve!: (value:number) => void;
    let calls = 0;
    const cache = inventory.createInventoryCache(() => ++calls === 1 ? new Promise<number>(r => resolve=r) : Promise.resolve(2));
    const old = cache.get();
    cache.invalidate();
    resolve(1);
    await old;
    expect(await cache.get()).toBe(2);
  });
});
