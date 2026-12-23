import { beforeEach, describe, expect, test } from "bun:test";
import { Database } from "bun:sqlite";
import { purgeContentFiles, setContentsArchived, tidyPublished } from "../packages/content-engine/src";
import { buildContentListQueries, buildQuickCountsQuery, parseListFilters, type ContentListQuery } from "../apps/web/src/lib/server/content-list";
import { useFakeDb } from "./helpers/fake-db";

/** Built before the fake database is in place: only their SQL is used. */
const listOf = (query: Partial<ContentListQuery>) => buildContentListQueries({ workspaceId: "ws_a", limit: 100, ...query });
const pages = Object.fromEntries(Object.entries({
  plain: {}, only: { archived: "only" }, all: { archived: "all" }, posted: { posted: "yes" }, postedOnly: { posted: "yes", archived: "only" }, unposted: { posted: "no" }, search: { q: "Judul" },
  purged: { files: "purged" }, downloaded: { downloaded: true }, bySource: { sourceKeys: ["x:3"] }, stage: { pipelineStage: "published" }, trash: { trash: true },
} as Record<string, Partial<ContentListQuery>>).map(([name, query]) => [name, listOf(query)]));
const counts = buildQuickCountsQuery("ws_a", new Date("2026-12-23T05:00:00Z"));

const now = new Date("2026-12-23T05:00:00Z"), ago = (days: number) => new Date(now.getTime() - days * 86_400_000);
let contents: any[], outputs: any[], assets: any[], publications: any[], renders: any[], jobs: any[], prefs: any;
const fake = useFakeDb((table) => {
  const { schema } = fake;
  if (table === schema.contents) return contents;
  if (table === schema.contentOutputs) return outputs;
  if (table === schema.mediaAssets) return assets;
  if (table === schema.publications) return publications;
  if (table === schema.renders) return renders;
  if (table === schema.jobs) return jobs;
  if (table === schema.appSettings) return prefs ? [{ key: "workspace_prefs:ws_a", value: prefs }] : [];
  return [];
});
const asset = (id: string, role: string, type: string, storageKey: string, metadata: any = { importedAt: "x" }) => ({ id, contentId: "c1", role, type, storageKey, metadata });
beforeEach(() => {
  fake.writes.length = 0;
  contents = [{ id: "c1", workspaceId: "ws_a", sourceUrl: "https://x.com/a/status/1", mediaPurgedAt: null, mediaPurge: null, archivedAt: null, deletedAt: null }];
  outputs = [{ id: "out_1", contentId: "c1", status: "rendered", activeRenderId: "rnd_1" }];
  assets = [
    asset("video", "source", "video", "content/c1/source/clip.mp4", { importedAt: "x", browserPreview: { status: "ready", storageKey: "content/c1/source/clip.preview.mp4" } }),
    asset("upload", "source", "video", "content/c1/source/sendiri.mp4", { fileDigest: "d" }),
    asset("elsewhere", "source", "video", "workspaces/ws_a/library/bersama.mp4", { libraryAssetId: "lib_1" }),
    asset("photo", "source", "image", "content/c1/source/foto.jpg"), asset("frame", "frame", "image", "content/c1/frames/frame-1.jpg"), asset("song", "music", "audio", "content/c1/music/lagu.mp3"),
    asset("render", "render", "video", "content/c1/outputs/out_1/video/render-v2.mp4"), asset("cover", "cover", "image", "content/c1/outputs/out_1/video/cover-v2.jpg"),
  ];
  publications = [{ id: "pub_1", contentId: "c1", workspaceId: "ws_a", platform: "instagram", status: "published", postId: "post_1", socialAccountId: "acc", outputId: "out_1", publishedAt: ago(2), updatedAt: ago(2), options: { kind: "reels" }, settings: { asal: 1 } }];
  renders = [{ outputId: "out_1", completedAt: ago(3) }];
  jobs = [];
  prefs = { afterPublish: { deleteFilesSince: ago(5).toISOString(), archiveSince: ago(5).toISOString(), delayDays: 1 } };
});
const written = (table: unknown, kind = "update") => fake.writes.filter((write) => write.table === table && write.kind === kind).map((write) => write.data as any);
function storage() {
  const deleted: string[] = [], prefixes: string[] = [];
  return { deleted, prefixes, provider: {
    list: async (prefix: string) => ["render-v1.mp4", "render-v2.mp4", "cover-v1.jpg", "cover-v2.jpg"].map((name) => ({ storageKey: `${prefix}out_1/video/${name}` })),
    delete: async (key: string) => { deleted.push(key); }, deletePrefix: async (prefix: string) => { prefixes.push(prefix); },
  } as any };
}

describe("Setelah tayang: only the renders and the source videos go", () => {
  test("every version of the render, the videos and their previews; nothing outside the content's folder", async () => {
    const { provider, deleted, prefixes } = storage();
    const [result] = await purgeContentFiles(["c1"], "ws_a", "system", { scope: "videos", auto: true, storage: provider });
    expect(result).toMatchObject({ id: "c1", ok: true, lost: 1 });
    expect(deleted.sort()).toEqual(["content/c1/outputs/out_1/video/render-v1.mp4", "content/c1/outputs/out_1/video/render-v2.mp4", "content/c1/source/clip.mp4", "content/c1/source/clip.preview.mp4", "content/c1/source/sendiri.mp4"]);
    expect(prefixes).toEqual(["renders/out_1"]);
    // Pictures, frames, music and covers keep their file and are not marked.
    expect(written(fake.schema.mediaAssets).map((data) => Boolean(data.metadata.purged))).toEqual([true, true, true]);
    expect(written(fake.schema.contents)).toEqual([expect.objectContaining({ mediaPurgedBy: "system", mediaPurge: { outputs: ["out_1"], lost: ["upload"], scope: "videos", auto: true } })]);
    expect(written(fake.schema.contentOutputs)).toEqual([expect.objectContaining({ status: "draft", activeRenderId: null })]);
  });
  test("Hapus file by hand still removes everything", async () => {
    const { provider, deleted, prefixes } = storage();
    await purgeContentFiles(["c1"], "ws_a", "usr", { storage: provider });
    expect([deleted, prefixes]).toEqual([[], ["content/c1", "renders/out_1"]]);
    expect(written(fake.schema.contents)[0].mediaPurge).toEqual({ outputs: ["out_1"], lost: ["upload", "song"] });
  });
  test("a content being rendered is left alone", async () => {
    const { provider, deleted } = storage();
    outputs = [{ ...outputs[0], status: "rendering" }];
    expect((await purgeContentFiles(["c1"], "ws_a", "system", { scope: "videos", storage: provider }))[0].ok).toBe(false);
    expect([deleted, fake.writes]).toEqual([[], []]);
  });
});

describe("the worker's round", () => {
  const purges: string[] = [];
  const round = (answer: any = { ok: true }) => tidyPublished({ now, purge: async (id) => { purges.push(id); return { id, ...answer }; } });
  beforeEach(() => { purges.length = 0; });
  test("files, then Arsip, and the post is marked so it never happens twice", async () => {
    expect(await round()).toEqual({ purged: ["c1"], archived: ["c1"] });
    expect(written(fake.schema.contents)).toEqual([{ archivedAt: now, archivedBy: "system" }]);
    const marks = written(fake.schema.publications);
    expect(marks.at(-1).settings).toEqual({ asal: 1, tidied: { files: now.toISOString(), archive: now.toISOString() } });
    publications = [{ ...publications[0], settings: marks.at(-1).settings }];
    fake.writes.length = 0;
    expect(await round()).toEqual({ purged: [], archived: [] });
    expect(fake.writes).toEqual([]);
  });
  test("nothing with the switches off, or only the one that is on", async () => {
    prefs = null;
    expect(await round()).toEqual({ purged: [], archived: [] });
    prefs = { afterPublish: { deleteFilesSince: null, archiveSince: null, delayDays: 0 } };
    expect(await round()).toEqual({ purged: [], archived: [] });
    prefs = { afterPublish: { deleteFilesSince: null, archiveSince: ago(5).toISOString(), delayDays: 0 } };
    expect(await round()).toEqual({ purged: [], archived: ["c1"] });
    expect(purges).toEqual([]);
  });
  test("TikTok alone never starts it; a TikTok post still waiting holds it", async () => {
    publications = [{ ...publications[0], platform: "tiktok" }];
    expect(await round()).toEqual({ purged: [], archived: [] });
    publications = [{ ...publications[0], platform: "facebook" }, { ...publications[0], id: "pub_2", platform: "tiktok", status: "queued", publishedAt: null }];
    expect(await round()).toEqual({ purged: [], archived: [] });
    expect(fake.writes).toEqual([]);
  });
  test("a post whose job is still running (its Story is being made) waits", async () => {
    jobs = [{ payload: { publicationId: "pub_1" } }];
    expect(await round()).toEqual({ purged: [], archived: [] });
  });
  test("files that could not be removed: not archived, not marked, tried again later", async () => {
    contents[0].id = "c_err"; outputs[0].contentId = "c_err"; publications[0].contentId = "c_err";
    expect(await round({ ok: false, error: "File belum terhapus. Coba lagi." })).toEqual({ purged: [], archived: [] });
    expect(fake.writes).toEqual([]);
    await round();
    expect(purges).toEqual(["c_err"]);
    expect(await tidyPublished({ now: new Date(now.getTime() + 61 * 60_000), purge: async (id) => ({ id, ok: true }) })).toEqual({ purged: ["c_err"], archived: ["c_err"] });
  });
  test("files already gone by hand: only marked", async () => {
    contents[0].mediaPurgedAt = ago(1);
    expect(await round()).toEqual({ purged: [], archived: ["c1"] });
    expect(purges).toEqual([]);
    expect(written(fake.schema.publications).at(-1).settings.tidied).toHaveProperty("files");
  });
});

describe("Konten", () => {
  const sqlite = () => {
    const base = new Database(":memory:");
    base.exec(`CREATE TABLE contents (id TEXT, workspace_id TEXT, source_key TEXT, title TEXT, title_locked INTEGER DEFAULT 0, source_type TEXT, source_url TEXT, source_external_id TEXT, source_text TEXT, context TEXT, content_status TEXT, curated_at TEXT, curated_by TEXT, deleted_at TEXT, deleted_by TEXT, media_purged_at TEXT, media_purged_by TEXT, media_purge TEXT, archived_at TEXT, archived_by TEXT, created_by TEXT, created_at TEXT, updated_at TEXT);
      CREATE TABLE captions (id TEXT, content_id TEXT, rendered_content TEXT, created_at TEXT); CREATE TABLE publications (id TEXT, content_id TEXT, status TEXT);
      CREATE TABLE content_downloads (id TEXT, content_id TEXT, output_id TEXT, render_id TEXT, channel TEXT, downloaded_at TEXT); CREATE TABLE renders (id TEXT, output_id TEXT, status TEXT, completed_at TEXT);
      CREATE TABLE content_outputs (id TEXT, content_id TEXT, status TEXT, active_render_id TEXT);
      INSERT INTO contents (id,workspace_id,source_key,title,content_status,created_at,archived_at,media_purged_at,deleted_at) VALUES
        ('1_baru','ws_a','x:1','Judul satu','generated','2026-12-01',NULL,NULL,NULL), ('2_tayang','ws_a','x:2','Judul dua','generated','2026-12-02',NULL,NULL,NULL),
        ('3_arsip','ws_a','x:3','Judul tiga','generated','2026-12-03','2026-12-04','2026-12-04',NULL), ('4_arsip_manual','ws_a','x:4','Judul empat','generated','2026-12-04','2026-12-05',NULL,NULL),
        ('5_sampah','ws_a','x:5','Judul lima','generated','2026-12-05','2026-12-05',NULL,'2026-12-06'), ('6_lain','ws_b','x:6','Judul enam','generated','2026-12-06',NULL,NULL,NULL);
      INSERT INTO publications VALUES ('p2','2_tayang','published'), ('p3','3_arsip','published'); INSERT INTO content_downloads (id,content_id) VALUES ('d2','2_tayang'), ('d4','4_arsip_manual');`);
    return base;
  };
  const rows = (query: any) => { const { sql, params } = query.toSQL(); const base = sqlite(); try { return base.query(sql.replaceAll("utf8mb4_bin", "binary")).all(...params as any[]) as any[]; } finally { base.close(); } };
  const ids = (name: string) => rows(pages[name].page).map((row) => row.id[0]).sort().join("");
  test("archived contents leave the list, and show where finished work is looked for", () => {
    expect(Object.fromEntries(Object.keys(pages).map((name) => [name, ids(name)]))).toEqual({
      plain: "12", only: "34", all: "1234", posted: "23", postedOnly: "3", unposted: "1", search: "1234", purged: "3", downloaded: "2", bySource: "3", stage: "23", trash: "5",
    });
  });
  test("the numbers on the shortcuts are what they list", () => {
    // createdToday, renderedToday, downloadedToday, ready, then published, archived, purged.
    expect(Object.values(rows(counts)[0]).slice(4)).toEqual([2, 2, 1]);
    for (const [name, total] of [["posted", 2], ["only", 2], ["purged", 1]] as const) expect(rows(pages[name].counts).reduce((sum, row) => sum + row.total, 0)).toBe(total);
  });
  test("?archived=", () => {
    const read = (value: string) => parseListFilters(new URLSearchParams(value), "ws_a").query.archived;
    expect([read(""), read("archived=only"), read("archived=1"), read("archived=all"), read("archived=entah")]).toEqual([undefined, "only", "only", "all", undefined]);
  });
});

describe("POST /api/content/archive", () => {
  async function call(body: unknown, { origin = "http://localhost" } = {}) {
    const { POST } = await import("../apps/web/src/routes/api/content/archive/+server");
    const workspace = { id: "ws_a", name: "Uji", slug: "uji" }, url = new URL("http://localhost/api/content/archive");
    try {
      const response = await (POST as any)({ url, request: new Request(url, { method: "POST", headers: { origin, "content-type": "application/json" }, body: JSON.stringify(body) }),
        locals: { user: { id: "usr", username: "u", name: "U", email: "u@example.invalid", role: "editor" }, workspace, membership: { workspaceId: "ws_a", role: "creator", viaAppAdmin: false }, workspaces: [{ ...workspace, role: "creator" }] } });
      return { status: response.status, body: await response.json() };
    } catch (error: any) { if (typeof error?.status === "number") return { status: error.status, body: error.body }; throw error; }
  }
  test("in, and out again, with the history written", async () => {
    expect(await call({ ids: ["c1"] })).toEqual({ status: 200, body: { ids: ["c1"], more: false } });
    expect(written(fake.schema.contents)[0]).toMatchObject({ archivedBy: "usr" });
    expect(written(fake.schema.auditLogs, "insert")[0]).toEqual([expect.objectContaining({ eventType: "content.archived", entityId: "c1", actorId: "usr" })]);
    fake.writes.length = 0;
    await call({ ids: ["c1"], archived: false });
    expect(written(fake.schema.contents)).toEqual([{ archivedAt: null, archivedBy: null }]);
  });
  test("bad requests change nothing", async () => {
    for (const body of [null, {}, { ids: [] }, { ids: ["c1"], archived: "ya" }]) expect((await call(body)).status).toBe(400);
    expect((await call({ ids: ["c1"] }, { origin: "https://lain.example" })).status).toBe(403);
    expect(await setContentsArchived([], "ws_a", "usr", true)).toEqual([]);
    expect(fake.writes).toEqual([]);
  });
});
