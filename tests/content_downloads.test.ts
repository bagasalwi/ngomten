import { beforeEach, describe, expect, test } from "bun:test";
import { useFakeDb } from "./helpers/fake-db";
import { workspaceLocals } from "./helpers/workspace-locals";

// Download (0044): downloads are recorded with the render they were, and the editor warns once the
// output changed after a download.
const output = { id: "out_1", contentId: "cnt_1", type: "video", config: {}, status: "rendered", activeRenderId: "rnd_2", name: "Instagram Reel", contentTitle: "Frieren", createdAt: new Date("2026-11-07T00:00:00Z") };
let outputRows: any[] = [output];
let downloadRows: any[] = [];
let renderAssets: any[] = [];
const fake = useFakeDb((table) => {
  if (table === fake.schema.contentOutputs) return outputRows.map((row) => ({ output: row, ...row }));
  if (table === fake.schema.contents) return [{ id: "cnt_1", workspaceId: "ws_mokultur", title: "Frieren" }];
  if (table === fake.schema.mediaAssets) return renderAssets;
  if (table === fake.schema.contentDownloads) return downloadRows;
  return [];
});

const { downloadFreshness, downloadLabel, latestDownloadByOutput } = await import("../apps/web/src/lib/downloads");
const { markDownloaded, recordDownload, unmarkDownloaded } = await import("../apps/web/src/lib/server/content-downloads");
const markRoute = await import("../apps/web/src/routes/api/content/downloads/mark/+server");
const unmarkRoute = await import("../apps/web/src/routes/api/content/downloads/unmark/+server");
const outputDownloadRoute = await import("../apps/web/src/routes/api/outputs/[id]/download/+server");
const contentDownloadsRoute = await import("../apps/web/src/routes/api/content/[id]/downloads/+server");

const writesOf = (kind: string, table: unknown) => fake.writes.filter((write) => write.kind === kind && write.table === table);
const actor = { userId: "usr_1", type: "user" as const, tokenId: null, tokenName: null };
const video = (renderId = "rnd_2") => ({ outputId: "out_1", renderId, position: 0, storageKey: `renders/out_1/${renderId}.mp4`, mimeType: "video/mp4", type: "video", originalFilename: null, createdAt: new Date("2026-11-07T07:00:00Z") });
beforeEach(() => {
  fake.writes.length = 0;
  outputRows = [output];
  downloadRows = [];
  renderAssets = [video()];
});

describe("downloadFreshness", () => {
  const outputs = [{ id: "out_1", status: "rendered", activeRenderId: "rnd_2" }];
  test("current, edited after the download, or replaced by a newer render", () => {
    expect(downloadFreshness({ outputId: "out_1", renderId: "rnd_2" }, outputs)).toBe("current");
    expect(downloadFreshness({ outputId: "out_1", renderId: "rnd_2" }, [{ ...outputs[0], status: "ready" }])).toBe("edited");
    expect(downloadFreshness({ outputId: "out_1", renderId: "rnd_1" }, outputs)).toBe("rerendered");
    expect(downloadFreshness({ outputId: "out_gone", renderId: "rnd_1" }, outputs)).toBe("unknown");
  });
  test("labels say when and who, WIB", () => {
    const at = "2026-11-07T07:20:00Z";
    expect(downloadLabel({ downloadedAt: at, by: { name: "Bagas", username: "bagasalwi", token: null } }, new Date("2026-11-07T10:00:00Z"))).toBe("Di-download 7 Nov 14.20 oleh @bagasalwi");
    expect(downloadLabel({ downloadedAt: at, by: { name: "Bagas", username: "bagasalwi", token: "OpenBot" } }, new Date("2026-11-07T10:00:00Z"))).toBe("Di-download 7 Nov 14.20 oleh token OpenBot");
    expect(downloadLabel({ downloadedAt: at, channel: "manual", by: { name: "Bagas", username: "bagasalwi", token: null } }, new Date("2026-11-07T10:00:00Z"))).toBe("Ditandai di-download 7 Nov 14.20 oleh @bagasalwi");
    expect([...latestDownloadByOutput([{ id: "b", outputId: "o" }, { id: "a", outputId: "o" }]).values()].map((row) => row.id)).toEqual(["b"]);
  });
});

describe("recordDownload", () => {
  const input = { workspaceId: "ws_mokultur", contentId: "cnt_1", outputId: "out_1", renderId: "rnd_2", kind: "video" as const, channel: "web" as const, actor };
  test("a new download is a row and an audit entry", async () => {
    const result = await recordDownload({ ...input, note: "  diposting ke IG  " });
    expect(result.created).toBe(true);
    expect(writesOf("insert", fake.schema.contentDownloads)[0].data).toMatchObject({ contentId: "cnt_1", outputId: "out_1", renderId: "rnd_2", userId: "usr_1", channel: "web", kind: "video", note: "diposting ke IG" });
    expect(writesOf("insert", fake.schema.auditLogs)[0].data).toMatchObject({ eventType: "content.downloaded", entityId: "cnt_1", actorId: "usr_1", details: { channel: "web", kind: "video", actor: { type: "user" } } });
  });
  test("the same file again within two minutes stays one download (a note still lands)", async () => {
    downloadRows = [{ id: "dl_1" }];
    expect(await recordDownload({ ...input, note: "IG" })).toEqual({ id: "dl_1", created: false });
    expect(writesOf("insert", fake.schema.contentDownloads)).toEqual([]);
    expect(writesOf("update", fake.schema.contentDownloads)[0].data).toEqual({ note: "IG" });
  });
});

describe("GET /api/outputs/<id>/download", () => {
  const call = (method = "GET", search = "") => outputDownloadRoute.GET({
    params: { id: "out_1" }, locals: workspaceLocals({ id: "usr_1", username: "bagas", name: "Bagas", email: "b@example.invalid", role: "editor" }, "creator"),
    request: new Request(`http://local/api/outputs/out_1/download${search}`, { method }), url: new URL(`http://local/api/outputs/out_1/download${search}`),
  } as any);
  test("the video redirects to its file and is recorded with its render", async () => {
    const response = await call().catch((thrown) => thrown);
    expect(response.status).toBe(303);
    expect(response.location).toContain("/api/storage/renders/out_1/rnd_2.mp4?download=1");
    expect(writesOf("insert", fake.schema.contentDownloads)[0].data).toMatchObject({ outputId: "out_1", renderId: "rnd_2", kind: "video", channel: "web", userId: "usr_1" });
  });
  test("HEAD is not a download", async () => {
    await call("HEAD").catch(() => undefined);
    expect(writesOf("insert", fake.schema.contentDownloads)).toEqual([]);
  });
  test("?part=cover sends the render's cover and records it as a cover", async () => {
    // The fake answers every media query with the same rows: one file stands for the render and its cover.
    renderAssets = [{ ...video(), storageKey: "renders/out_1/cover.jpg", originalFilename: "cover.jpg" }];
    const response = await call("GET", "?part=cover").catch((thrown) => thrown);
    expect(response.status).toBe(303);
    expect(response.location).toContain("renders/out_1/cover.jpg");
    expect(writesOf("insert", fake.schema.contentDownloads)[0].data).toMatchObject({ kind: "cover" });
  });
});

describe("POST /api/content/<id>/downloads", () => {
  const post = (body: unknown, locals = workspaceLocals()) => contentDownloadsRoute.POST({
    params: { id: "cnt_1" }, locals, request: new Request("http://local", { method: "POST", body: JSON.stringify(body) }),
  } as any).catch((thrown: any) => thrown);
  test("records the only rendered output, channel share", async () => {
    const response = await post({ channel: "share", note: "IG @mokultur" });
    expect(response.status).toBe(201);
    expect(writesOf("insert", fake.schema.contentDownloads)[0].data).toMatchObject({ outputId: "out_1", renderId: "rnd_2", channel: "share", kind: "video", note: "IG @mokultur" });
  });
  test("an agent's token makes the channel api", async () => {
    const locals = { ...workspaceLocals(), apiToken: { id: "tok_1", name: "OpenBot", scopes: ["content:write"] } };
    await post({}, locals);
    expect(writesOf("insert", fake.schema.contentDownloads)[0].data).toMatchObject({ channel: "api", tokenId: "tok_1" });
  });
  test("refuses unknown channels and content without a render", async () => {
    expect((await post({ channel: "fax" })).status).toBe(400);
    renderAssets = [];
    expect((await post({})).status).toBe(409);
  });
  test("several rendered outputs need an outputId", async () => {
    outputRows = [output, { ...output, id: "out_2", name: "Carousel", type: "carousel", activeRenderId: "rnd_9" }];
    renderAssets = [video(), { ...video("rnd_9"), outputId: "out_2", mimeType: "image/png", type: "image" }];
    const response = await post({});
    expect(response.status).toBe(400);
    expect(response.body.message).toContain("outputId");
    expect((await post({ outputId: "out_9" })).status).toBe(404);
  });
});

// Tandai sudah di-download: renders taken before downloads were recorded (7 Nov 2026) or outside Ngomten.
describe("Tandai sudah di-download", () => {
  test("a manual download per rendered output, with its render, and one activity entry", async () => {
    const result = await markDownloaded({ workspaceId: "ws_mokultur", contentIds: ["cnt_1"], actor, note: "lama" });
    expect(result.skipped).toEqual([]);
    expect(result.marked).toEqual([{ contentId: "cnt_1", downloadIds: [expect.stringMatching(/^dl_/)] }]);
    expect((writesOf("insert", fake.schema.contentDownloads)[0].data as any[])[0]).toMatchObject({ contentId: "cnt_1", outputId: "out_1", renderId: "rnd_2", kind: "video", channel: "manual", userId: "usr_1", note: "lama" });
    expect((writesOf("insert", fake.schema.auditLogs)[0].data as any[])[0]).toMatchObject({ eventType: "content.marked_downloaded", entityId: "cnt_1", details: { channel: "manual", outputIds: ["out_1"] } });
  });
  test("skips contents already downloaded, without a render, or not in this workspace", async () => {
    downloadRows = [{ contentId: "cnt_1" }];
    expect((await markDownloaded({ workspaceId: "ws_mokultur", contentIds: ["cnt_1", "cnt_other"], actor })).skipped).toEqual([
      { contentId: "cnt_1", reason: "Sudah di-download." }, { contentId: "cnt_other", reason: "Konten tidak ditemukan." },
    ]);
    downloadRows = [];
    renderAssets = [];
    expect((await markDownloaded({ workspaceId: "ws_mokultur", contentIds: ["cnt_1"], actor })).skipped).toEqual([{ contentId: "cnt_1", reason: "Belum ada hasil render." }]);
    expect(writesOf("insert", fake.schema.contentDownloads)).toEqual([]);
  });
  test("Hapus tanda / Urungkan removes manual marks only, and says so in the activity", async () => {
    downloadRows = [{ id: "dl_m1", contentId: "cnt_1" }];
    expect(await unmarkDownloaded({ workspaceId: "ws_mokultur", actor, downloadIds: ["dl_m1"] })).toEqual({ removed: 1, contentIds: ["cnt_1"] });
    expect(writesOf("delete", fake.schema.contentDownloads)).toHaveLength(1);
    expect((writesOf("insert", fake.schema.auditLogs)[0].data as any[])[0]).toMatchObject({ eventType: "content.download_unmarked", details: { downloadIds: ["dl_m1"] } });
    downloadRows = [];
    expect(await unmarkDownloaded({ workspaceId: "ws_mokultur", actor, contentIds: ["cnt_1"] })).toEqual({ removed: 0, contentIds: [] });
  });
  const call = (route: any, body: unknown) => route.POST({ locals: workspaceLocals(), request: new Request("http://local", { method: "POST", body: JSON.stringify(body) }) } as any).catch((thrown: any) => thrown);
  test("POST /api/content/downloads/mark: ids, or every content a filter lists", async () => {
    const byIds = await call(markRoute, { ids: ["cnt_1"] });
    expect(byIds.status).toBe(200);
    expect(await byIds.json()).toMatchObject({ marked: [{ contentId: "cnt_1" }], downloadIds: [expect.any(String)], more: false });
    fake.writes.length = 0;
    const byQuery = await call(markRoute, { query: "?downloaded=ready&kind=reel" });
    expect(await byQuery.json()).toMatchObject({ marked: [{ contentId: "cnt_1" }] });
    expect((await call(markRoute, {})).status).toBe(400);
    expect((await call(markRoute, { ids: Array.from({ length: 501 }, (_, index) => `cnt_${index}`) })).status).toBe(400);
    expect((await call(markRoute, { query: "date=besok" })).status).toBe(400);
  });
  test("POST /api/content/downloads/unmark needs ids", async () => {
    expect((await call(unmarkRoute, {})).status).toBe(400);
    downloadRows = [{ id: "dl_m1", contentId: "cnt_1" }];
    expect(await (await call(unmarkRoute, { downloadIds: ["dl_m1"] })).json()).toEqual({ removed: 1, contentIds: ["cnt_1"] });
  });
});
