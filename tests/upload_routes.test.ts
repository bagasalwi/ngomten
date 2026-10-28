import { afterAll, beforeAll, describe, expect, test } from "bun:test";
import { mkdtemp, rm } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";

/**
 * A file sent in pieces ends up exactly like one posted whole: the same media_assets row (content
 * assets) and the same branding answer; a repeated final request gets the first answer once.
 * The database is the in-memory fake (no server is ever contacted).
 */
process.env.DATABASE_URL = "mysql://nobody:nobody@127.0.0.1:1/fake_test";
const root = await mkdtemp(join(tmpdir(), "upload-routes-test-"));
process.env.STORAGE_LOCAL_DIR = root;
process.env.STORAGE_DRIVER = "local";

const { useFakeDb } = await import("./helpers/fake-db");
const { schema } = await import("../packages/database/src");
const fake = useFakeDb((table) => (table === schema.contents ? [{ id: "cnt_1", workspaceId: "ws_1" }] : []));
const locals = { user: { id: "usr_1", role: "editor" }, workspace: { id: "ws_1", name: "W", slug: "w" }, membership: { workspaceId: "ws_1", role: "creator", viaAppAdmin: false }, workspaces: [] };
const owner = { userId: "usr_1", workspaceId: "ws_1" };
const origin = "http://localhost";

let chunked: typeof import("../apps/web/src/lib/server/chunked-uploads");
let assets: typeof import("../apps/web/src/routes/api/content/[id]/assets/+server");
let branding: typeof import("../apps/web/src/routes/api/branding/upload/+server");
beforeAll(async () => {
  chunked = await import("../apps/web/src/lib/server/chunked-uploads");
  assets = await import("../apps/web/src/routes/api/content/[id]/assets/+server");
  branding = await import("../apps/web/src/routes/api/branding/upload/+server");
});
afterAll(() => rm(root, { recursive: true, force: true }));

const png = () => {
  const bytes = new Uint8Array(4096);
  bytes.set([137, 80, 78, 71, 13, 10, 26, 10]);
  crypto.getRandomValues(bytes.subarray(8));
  return bytes;
};
async function sendInPieces(bytes: Uint8Array, name: string, type: string) {
  const upload = await chunked.createChunkedUpload(owner, { name, type, size: bytes.length });
  const cut = Math.max(1, Math.min(1000, bytes.length - 1));
  await chunked.appendChunk(upload.id, owner, 0, new Blob([bytes.subarray(0, cut)]).stream());
  await chunked.appendChunk(upload.id, owner, cut, new Blob([bytes.subarray(cut)]).stream());
  await chunked.completeChunkedUpload(upload.id, owner);
  return upload.id;
}
async function call(handler: any, path: string, init: RequestInit, params: Record<string, string> = {}) {
  const url = new URL(path, origin);
  try {
    const response: Response = await handler({ locals, params, url, request: new Request(url, init) });
    return { status: response.status, body: await response.json() };
  } catch (error: any) {
    return { status: error?.status ?? 500, body: error?.body ?? { message: String(error) } };
  }
}
const form = (entries: Record<string, string | File>) => {
  const data = new FormData();
  for (const [key, value] of Object.entries(entries)) data.append(key, value);
  return data;
};
const json = (body: unknown) => ({ method: "POST", body: JSON.stringify(body), headers: { "content-type": "application/json", origin } });
const inserts = () => fake.writes.filter((write) => write.kind === "insert" && write.table === schema.mediaAssets);

describe("content assets: whole or in pieces", () => {
  test("both ways give the same media_assets row", async () => {
    const bytes = png();
    const direct = await call(assets.POST, "/api/content/cnt_1/assets", { method: "POST", body: form({ file: new File([bytes], "foto.png", { type: "image/png" }) }) }, { id: "cnt_1" });
    expect(direct.status).toBe(201);
    const id = await sendInPieces(bytes, "foto.png", "image/png");
    const pieced = await call(assets.POST, "/api/content/cnt_1/assets", json({ uploadId: id }), { id: "cnt_1" });
    expect(pieced.status).toBe(201);
    const strip = (asset: any) => ({ ...asset, metadata: { ...asset.metadata } });
    expect(strip(pieced.body.asset)).toEqual(strip(direct.body.asset));
    expect(pieced.body.asset).toMatchObject({ role: "source", type: "image", mimeType: "image/png", originalFilename: "foto.png", contentId: "cnt_1" });
    expect(pieced.body.reused).toBe(false);
    const rows = inserts().slice(-2).map((write) => write.data);
    expect(rows[1]).toEqual(rows[0]);
  });

  test("the final request again (its answer was lost) answers the same without a second row", async () => {
    const id = await sendInPieces(png(), "lagi.png", "image/png");
    const before = inserts().length;
    const first = await call(assets.POST, "/api/content/cnt_1/assets", json({ uploadId: id }), { id: "cnt_1" });
    const again = await call(assets.POST, "/api/content/cnt_1/assets", json({ uploadId: id }), { id: "cnt_1" });
    expect(first.status).toBe(201);
    expect(again).toEqual(first);
    expect(inserts().length).toBe(before + 1);
  });

  test("the same checks apply: type, accept=video, unknown or foreign uploads, origin", async () => {
    const text = await sendInPieces(new TextEncoder().encode("bukan gambar ".repeat(100)), "catatan.txt", "text/plain");
    expect((await call(assets.POST, "/api/content/cnt_1/assets", json({ uploadId: text }), { id: "cnt_1" })).status).toBe(400);
    // The refused file is still there for another try (nothing was used).
    expect((await chunked.getChunkedUpload(text, owner)).used).toBeUndefined();
    const unknown = await call(assets.POST, "/api/content/cnt_1/assets", json({ uploadId: "up_000000000000000000000000" }), { id: "cnt_1" });
    expect(unknown.status).toBe(400);
    expect(unknown.body.message).toBe("Unggahan file tidak lengkap. Pilih file lagi.");
    const foreign = await chunked.createChunkedUpload({ userId: "usr_2", workspaceId: "ws_1" }, { name: "x.png", type: "image/png", size: 4096 });
    expect((await call(assets.POST, "/api/content/cnt_1/assets", json({ uploadId: foreign.id }), { id: "cnt_1" })).status).toBe(400);
    const crossSite = await call(assets.POST, "/api/content/cnt_1/assets", { ...json({ uploadId: text }), headers: { "content-type": "application/json", origin: "https://evil.example" } }, { id: "cnt_1" });
    expect(crossSite.status).toBe(403);
  });
});

describe("branding: whole or in pieces", () => {
  test("both ways store the image and answer the same shape", async () => {
    const bytes = png();
    const direct = await call(branding.POST, "/api/branding/upload", { method: "POST", body: form({ file: new File([bytes], "logo.png", { type: "image/png" }), category: "footer" }) });
    const id = await sendInPieces(bytes, "logo.png", "image/png");
    const pieced = await call(branding.POST, "/api/branding/upload", json({ uploadId: id, category: "footer" }));
    expect(direct.status).toBe(200);
    expect(pieced.status).toBe(200);
    expect(Object.keys(pieced.body).sort()).toEqual(Object.keys(direct.body).sort());
    expect(pieced.body.storageKey).toMatch(/^branding\/ws_1\/footer_\d+_[a-z0-9]+\.png$/);
    expect(pieced.body.contentType).toBe("image/png");
    const gif = await sendInPieces(new TextEncoder().encode("<svg/>"), "x.gif", "image/gif");
    expect((await call(branding.POST, "/api/branding/upload", json({ uploadId: gif, category: "logo" }))).status).toBe(400);
  });
});
