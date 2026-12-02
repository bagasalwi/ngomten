import { beforeEach, describe, expect, test } from "bun:test";
import { useFakeDb } from "./helpers/fake-db";
import { workspaceLocals } from "./helpers/workspace-locals";

// Tempat sampah aset (0047): Hapus moves the row and keeps the file; Pulihkan puts the same row
// back; a purge deletes every file that belonged to the asset. Pustaka files go the same way.
let trashRows: any[] = [];
let contentRows: any[] = [];
let assetRows: any[] = [];
let outputRows: any[] = [];
let slideRows: any[] = [];
const fake = useFakeDb((table) => {
  if (table === fake.schema.assetTrash) return trashRows;
  if (table === fake.schema.contents) return contentRows;
  if (table === fake.schema.mediaAssets) return assetRows;
  if (table === fake.schema.contentOutputs) return outputRows;
  if (table === fake.schema.carouselSlides) return slideRows;
  return [];
});

const { trashMediaAsset, trashLibraryAsset, restoreTrashedAsset, purgeAssetTrash, AssetTrashError } = await import("../packages/content-engine/src/asset-trash");
const { assetUsage, cleanAssetName, cleanFolder } = await import("../apps/web/src/lib/server/asset-library");
const bulk = await import("../apps/web/src/routes/api/assets/bulk/+server");

const writesOf = (kind: string, table: unknown) => fake.writes.filter((write) => write.kind === kind && write.table === table);
const asset = { id: "ast_1", contentId: "cnt_1", outputId: null, renderId: null, position: null, role: "source", type: "image", mimeType: "image/png", storageKey: "content/cnt_1/source/a.png", originalFilename: "a.png", width: null, height: null, duration: null, sizeBytes: 2048, metadata: { fileDigest: "abc" }, createdAt: new Date("2026-11-30T00:00:00Z") };
const libraryAsset = { id: "lib_1", workspaceId: "ws_mokultur", type: "image", mimeType: "image/png", storageKey: "library/ws_mokultur/b.png", name: "logo.png", folder: "Logo partner", width: null, height: null, duration: null, sizeBytes: 512, fileDigest: "def", createdBy: "usr_test", createdAt: new Date("2026-12-01T00:00:00Z"), updatedAt: new Date("2026-12-01T00:00:00Z") };

beforeEach(() => {
  fake.writes.length = 0;
  trashRows = [];
  contentRows = [{ id: "cnt_1", workspaceId: "ws_mokultur" }];
  assetRows = [];
  outputRows = [];
  slideRows = [];
});

describe("Hapus → Tempat sampah", () => {
  test("a content's file: the row moves, with every storage key it owns", async () => {
    await trashMediaAsset(asset as any, "ws_mokultur", "usr_test", { sizeBytes: 2048, files: ["content/cnt_1/thumbnails/ast_1-w320.jpg"] });
    const entry = writesOf("insert", fake.schema.assetTrash)[0].data as any;
    expect(entry).toMatchObject({ id: "ast_1", workspaceId: "ws_mokultur", kind: "content", contentId: "cnt_1", name: "a.png", sizeBytes: 2048, deletedBy: "usr_test" });
    expect(entry.payload.files).toEqual(["content/cnt_1/source/a.png", "content/cnt_1/thumbnails/ast_1-w320.jpg"]);
    expect(entry.payload.row).toMatchObject({ id: "ast_1", metadata: { fileDigest: "abc" } });
    expect(writesOf("delete", fake.schema.mediaAssets)).toHaveLength(1);
  });

  test("a Pustaka file keeps its Koleksi in the trashed row", async () => {
    await trashLibraryAsset(libraryAsset as any, "usr_test", { files: [] });
    const entry = writesOf("insert", fake.schema.assetTrash)[0].data as any;
    expect(entry).toMatchObject({ id: "lib_1", kind: "library", contentId: null, name: "logo.png", sizeBytes: 512 });
    expect(entry.payload.row.folder).toBe("Logo partner");
    expect(writesOf("delete", fake.schema.workspaceAssets)).toHaveLength(1);
  });
});

describe("Pulihkan", () => {
  test("puts the same row back and empties the trash entry", async () => {
    trashRows = [{ id: "ast_1", workspaceId: "ws_mokultur", kind: "content", contentId: "cnt_1", storageKey: asset.storageKey, sizeBytes: 2048, payload: { row: JSON.parse(JSON.stringify(asset)), files: [asset.storageKey] } }];
    expect(await restoreTrashedAsset("ast_1", "ws_mokultur")).toEqual({ kind: "content", contentId: "cnt_1" });
    const restored = writesOf("insert", fake.schema.mediaAssets)[0].data as any;
    expect(restored).toMatchObject({ id: "ast_1", storageKey: asset.storageKey, originalFilename: "a.png" });
    expect(restored.createdAt).toBeInstanceOf(Date);
    expect(restored.createdAt.toISOString()).toBe("2026-11-30T00:00:00.000Z");
    expect(writesOf("delete", fake.schema.assetTrash)).toHaveLength(1);
  });

  test("a file whose content is gone cannot go back", async () => {
    trashRows = [{ id: "ast_1", workspaceId: "ws_mokultur", kind: "content", contentId: "cnt_1", storageKey: asset.storageKey, sizeBytes: 1, payload: { row: { ...asset }, files: [] } }];
    contentRows = [];
    const failure = await restoreTrashedAsset("ast_1", "ws_mokultur").catch((error) => error);
    expect(failure).toBeInstanceOf(AssetTrashError);
    expect(failure.status).toBe(409);
    expect(writesOf("insert", fake.schema.mediaAssets)).toEqual([]);
    expect(writesOf("delete", fake.schema.assetTrash)).toEqual([]);
  });

  test("an entry that is not in the trash answers 404", async () => {
    const failure = await restoreTrashedAsset("ast_x", "ws_mokultur").catch((error) => error);
    expect(failure.status).toBe(404);
  });
});

describe("purge", () => {
  test("deletes every file of the entry, survives a file that is already gone, and reports the bytes", async () => {
    trashRows = [
      { id: "ast_1", storageKey: "k1", sizeBytes: 100, payload: { row: {}, files: ["k1", "k1-thumb", "k1-preview"] } },
      { id: "lib_1", storageKey: "k2", sizeBytes: 50, payload: { row: {} } },
    ];
    const deleted: string[] = [];
    const result = await purgeAssetTrash(async (key) => { deleted.push(key); if (key === "k1-thumb") throw new Error("ENOENT"); }, { workspaceId: "ws_mokultur" });
    expect(deleted).toEqual(["k1", "k1-thumb", "k1-preview", "k2"]);
    expect(result).toEqual({ ids: ["ast_1", "lib_1"], bytes: 150 });
    expect(writesOf("delete", fake.schema.assetTrash)).toHaveLength(2);
  });

  test("an empty id list purges nothing", async () => {
    trashRows = [{ id: "ast_1", storageKey: "k1", sizeBytes: 100, payload: { files: ["k1"] } }];
    expect(await purgeAssetTrash(async () => { throw new Error("must not run"); }, { ids: [] })).toEqual({ ids: [], bytes: 0 });
  });
});

describe("Dipakai di", () => {
  test("names the pages of a carousel and a design that uses the file", async () => {
    outputRows = [
      { id: "out_a", name: "Carousel berita", type: "carousel", config: {} },
      { id: "out_b", name: "Classic White Reel", type: "video", config: { secondaryImage: "ast_1" } },
      { id: "out_c", name: "Tidak memakai", type: "video", config: { secondaryImage: "ast_9" } },
    ];
    slideRows = [
      { outputId: "out_a", position: 0, content: { image: "ast_1" }, styleOverrides: null },
      { outputId: "out_a", position: 2, content: { imageUrl: `/api/storage/${asset.storageKey}` }, styleOverrides: null },
      { outputId: "out_a", position: 1, content: { image: "ast_7" }, styleOverrides: null },
    ];
    expect(await assetUsage(asset as any)).toEqual([
      { outputId: "out_a", outputName: "Carousel berita", outputType: "carousel", where: "Halaman 1, 3" },
      { outputId: "out_b", outputName: "Classic White Reel", outputType: "video", where: "Desain" },
    ]);
  });

  test("the bulk delete refuses a used source file until forced, and says which design", async () => {
    assetRows = [asset];
    outputRows = [{ id: "out_b", name: "Classic White Reel", type: "video", config: { secondaryImage: "ast_1" } }];
    const post = (body: unknown) => bulk.POST({ locals: workspaceLocals(), url: new URL("http://local/api/assets/bulk"), request: new Request("http://local/api/assets/bulk", { method: "POST", headers: { origin: "http://local", "content-type": "application/json" }, body: JSON.stringify(body) }) } as any);
    const checked = await post({ action: "check", ids: ["ast_1"] });
    expect(checked.status).toBe(200);
    expect((await checked.json()).inUse[0]).toMatchObject({ id: "ast_1", name: "a.png", uses: [{ outputName: "Classic White Reel", where: "Desain" }] });
    const refused = await post({ action: "delete", ids: ["ast_1"] });
    expect(refused.status).toBe(409);
    expect(writesOf("insert", fake.schema.assetTrash)).toEqual([]);
    expect((await post({ action: "delete" })).status).toBe(400);
    const forced = await post({ action: "delete", ids: ["ast_1"], force: true });
    expect(forced.status).toBe(200);
    expect(await forced.json()).toEqual({ deleted: 1 });
    expect(writesOf("insert", fake.schema.assetTrash)).toHaveLength(1);
  });
});

describe("names", () => {
  test("a file name is one line without path parts; an empty one keeps the old name", () => {
    expect(cleanAssetName("  logo/partner\n baru.png ", "x.png")).toBe("logo partner baru.png");
    expect(cleanAssetName("   ", "x.png")).toBe("x.png");
    expect(cleanAssetName("a".repeat(300), "x").length).toBe(200);
  });
  test("an empty Koleksi is none", () => {
    expect(cleanFolder("  Logo   partner ")).toBe("Logo partner");
    expect(cleanFolder("")).toBeNull();
    expect(cleanFolder(null)).toBeNull();
  });
});
