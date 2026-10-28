import { beforeEach, describe, expect, test } from "bun:test";
import { useFakeDb } from "./helpers/fake-db";
import { workspaceLocals } from "./helpers/workspace-locals";

// "Tandai sudah diposting": a render posted by hand, stored as a publication without an account.
const output = { id: "out_1", contentId: "cnt_1", type: "carousel", config: {}, status: "rendered", activeRenderId: "rnd_1", name: "Instagram Carousel", contentTitle: "Frieren", createdAt: new Date("2026-10-20T00:00:00Z") };
let publicationRows: any[] = [];
/** Answers for successive publication selects, before falling back to publicationRows. */
let publicationQueue: any[][] = [];
const fake = useFakeDb((table) => {
  if (table === fake.schema.publications && publicationQueue.length) return publicationQueue.shift()!;
  // outputInWorkspace reads { output }, outputDownload the flat columns: one row serves both.
  if (table === fake.schema.contentOutputs) return [{ output, ...output }];
  if (table === fake.schema.mediaAssets) return [1, 2].map((position) => ({ outputId: "out_1", renderId: "rnd_1", position, storageKey: `renders/out_1/slide-${position}.png`, mimeType: "image/png", type: "image", originalFilename: null, createdAt: new Date() }));
  if (table === fake.schema.publications) return publicationRows;
  return [];
});

const { parseManualPost, markPosted, removeManualPost } = await import("../apps/web/src/lib/server/manual-posts");
const { POST, DELETE } = await import("../apps/web/src/routes/api/outputs/[id]/manual-posts/+server");

const NOW = new Date("2026-10-28T12:40:00Z");
const writesOf = (kind: string, table: unknown) => fake.writes.filter((write) => write.kind === kind && write.table === table);
beforeEach(() => { fake.writes.length = 0; publicationRows = []; publicationQueue = []; });

describe("parseManualPost", () => {
  test("needs a platform; time defaults to now; links must be the platform's", () => {
    expect(parseManualPost({ platforms: [] }, NOW)).toEqual({ error: "Pilih Instagram, TikTok, atau keduanya." });
    expect(parseManualPost({ platforms: ["facebook"] }, NOW)).toEqual({ error: "Pilih Instagram, TikTok, atau keduanya." });
    const ok = parseManualPost({ platforms: ["instagram", "tiktok", "instagram"], links: { instagram: " https://www.instagram.com/p/ABC/ ", tiktok: "" }, caption: "Halo" }, NOW);
    expect(ok).toEqual({ input: { platforms: ["instagram", "tiktok"], links: { instagram: "https://www.instagram.com/p/ABC/" }, publishedAt: NOW, caption: "Halo" } });
    expect(parseManualPost({ platforms: ["instagram"], links: { instagram: "https://www.tiktok.com/@a/video/1" } }, NOW)).toEqual({ error: "Link Instagram harus alamat post dari instagram.com." });
    expect(parseManualPost({ platforms: ["tiktok"], links: { tiktok: "bukan link" } }, NOW)).toMatchObject({ error: expect.stringContaining("Link TikTok tidak valid") });
    expect(parseManualPost({ platforms: ["tiktok"], links: { tiktok: "https://vt.tiktok.com/ZS123/" } }, NOW)).toMatchObject({ input: { links: { tiktok: "https://vt.tiktok.com/ZS123/" } } });
  });

  test("a time in the past is kept, the future (beyond clock drift) is refused", () => {
    expect(parseManualPost({ platforms: ["instagram"], publishedAt: "2026-10-28T10:00:00.000Z" }, NOW)).toMatchObject({ input: { publishedAt: new Date("2026-10-28T10:00:00Z") } });
    expect(parseManualPost({ platforms: ["instagram"], publishedAt: "2026-10-28T12:43:00.000Z" }, NOW)).toMatchObject({ input: { platforms: ["instagram"] } });
    expect(parseManualPost({ platforms: ["instagram"], publishedAt: "2026-10-28T14:00:00.000Z" }, NOW)).toEqual({ error: "Waktu tayang belum terjadi. Pilih sekarang atau waktu sebelumnya." });
    expect(parseManualPost({ platforms: ["instagram"], publishedAt: "kemarin" }, NOW)).toEqual({ error: "Waktu tayang tidak valid." });
  });
});

describe("markPosted / removeManualPost", () => {
  const input = { platforms: ["instagram", "tiktok"] as Array<"instagram" | "tiktok">, links: { instagram: "https://www.instagram.com/p/ABC/" }, publishedAt: NOW, caption: "Caption" };

  test("a new mark is one published post with a target per platform and no account", async () => {
    const result = await markPosted({ workspaceId: "ws_mokultur", userId: "usr_1", output, input });
    expect(result.created).toHaveLength(2);
    expect(result.updated).toEqual([]);
    const [post] = writesOf("insert", fake.schema.socialPosts);
    expect(post.data).toMatchObject({ workspaceId: "ws_mokultur", createdBy: "usr_1", caption: "Caption", status: "published", sourceOutputId: "out_1", media: { kind: "carousel", manual: true, uploaded: false } });
    expect((post.data as any).media.files).toEqual([{ storageKey: "renders/out_1/slide-1.png", mimeType: "image/png" }, { storageKey: "renders/out_1/slide-2.png", mimeType: "image/png" }]);
    const [targets] = writesOf("insert", fake.schema.publications);
    expect(targets.data).toEqual([
      expect.objectContaining({ platform: "instagram", status: "published", socialAccountId: null, publishedAt: NOW, postUrl: "https://www.instagram.com/p/ABC/", settings: { manual: true, markedBy: "usr_1" }, contentId: "cnt_1", outputId: "out_1", options: { kind: "carousel" } }),
      expect.objectContaining({ platform: "tiktok", status: "published", socialAccountId: null, postUrl: null }),
    ]);
    expect(writesOf("insert", fake.schema.auditLogs)[0].data).toMatchObject({ eventType: "content.posted_manually", entityType: "content", entityId: "cnt_1" });
  });

  test("marking a platform again updates its mark instead of adding one", async () => {
    publicationRows = [
      { id: "pub_ig", platform: "instagram", postId: "sp_1", settings: JSON.stringify({ manual: true }), status: "published" },
      { id: "pub_api", platform: "tiktok", postId: "sp_2", settings: null, status: "published" },
    ];
    const result = await markPosted({ workspaceId: "ws_mokultur", userId: "usr_1", output, input });
    expect(result.updated).toEqual(["pub_ig"]);
    expect(writesOf("update", fake.schema.publications)[0].data).toMatchObject({ status: "published", publishedAt: NOW, postUrl: "https://www.instagram.com/p/ABC/" });
    // TikTok was sent from Mokusocial, not marked: the manual TikTok mark is a new target.
    expect(result.created).toHaveLength(1);
    expect((writesOf("insert", fake.schema.publications)[0].data as any[]).map((row) => row.platform)).toEqual(["tiktok"]);
  });

  test("only manual marks can be removed; the last one takes its post along", async () => {
    publicationRows = [{ id: "pub_api", platform: "instagram", postId: "sp_2", settings: {}, status: "published" }];
    expect(await removeManualPost({ workspaceId: "ws_mokultur", userId: "usr_1", output, publicationId: "pub_api" })).toBe(false);
    expect(fake.writes.filter((write) => write.kind === "delete")).toEqual([]);

    publicationRows = [{ id: "pub_ig", platform: "instagram", postId: "sp_1", settings: { manual: true }, status: "published" }];
    expect(await removeManualPost({ workspaceId: "ws_mokultur", userId: "usr_1", output, publicationId: "pub_ig" })).toBe(true);
    // The fake answers every select with the same rows, so the post still looks occupied here.
    expect(writesOf("delete", fake.schema.publications)).toHaveLength(1);
    expect(writesOf("insert", fake.schema.auditLogs)[0].data).toMatchObject({ eventType: "content.manual_post_removed" });
  });

  test("the post goes when no platform is left on it", async () => {
    // First select finds the mark, the second (what is left on its post) finds nothing.
    publicationQueue = [[{ id: "pub_ig", platform: "instagram", postId: "sp_1", settings: { manual: true }, status: "published" }], []];
    expect(await removeManualPost({ workspaceId: "ws_mokultur", userId: "usr_1", output, publicationId: "pub_ig" })).toBe(true);
    expect(writesOf("delete", fake.schema.publications)).toHaveLength(1);
    expect(writesOf("delete", fake.schema.socialPosts)).toHaveLength(1);
  });
});

describe("POST/DELETE /api/outputs/[id]/manual-posts", () => {
  const request = (method: string, body?: unknown) => new Request("http://localhost/api/outputs/out_1/manual-posts", {
    method, headers: { "content-type": "application/json" }, body: body === undefined ? undefined : JSON.stringify(body),
  });

  test("refuses a bad body, records a good one and answers with the publications", async () => {
    const bad = await POST({ locals: workspaceLocals(undefined, "creator"), params: { id: "out_1" }, request: request("POST", { platforms: [] }) } as any);
    expect(bad.status).toBe(400);
    expect(await bad.json()).toEqual({ error: "Pilih Instagram, TikTok, atau keduanya." });

    const ok = await POST({ locals: workspaceLocals(undefined, "creator"), params: { id: "out_1" }, request: request("POST", { platforms: ["instagram"] }) } as any);
    expect(ok.status).toBe(200);
    const body = await ok.json();
    expect(body.created).toHaveLength(1);
    expect(Array.isArray(body.publications)).toBe(true);
  });

  test("removing something that is not a manual mark is a 404", async () => {
    publicationRows = [{ id: "pub_api", platform: "instagram", postId: "sp_2", settings: null, status: "published" }];
    const url = new URL("http://localhost/api/outputs/out_1/manual-posts?publication=pub_api");
    await expect(DELETE({ locals: workspaceLocals(), params: { id: "out_1" }, url, request: request("DELETE") } as any)).rejects.toMatchObject({ status: 404 });
  });
});
