import { describe, expect, test } from "bun:test";
import { Database } from "bun:sqlite";
import { buildPostListQueries } from "../apps/web/src/lib/server/post-list";
import { needsLook, parsePostView, platformStates, postTime, postTitle, type PostLike } from "../apps/web/src/lib/post-row";

/** Publikasi: a searchable list with one row per post (audit D3, 23 Dec 2026). */
const NOW = Date.parse("2026-12-23T05:00:00Z"), at = (hours: number) => new Date(NOW + hours * 3_600_000).toISOString();
const target = (platform: string, status: string, change: object = {}) => ({ id: `${platform}_${status}`, platform, status, postUrl: null, publishedAt: null, updatedAt: at(-1), options: {}, ...change });
const post = (targets: any[], change: Partial<PostLike> = {}): PostLike => ({ caption: "Baris pertama\nBaris kedua", createdAt: at(-5), scheduledAt: null, targets, ...change });

describe("one state per platform", () => {
  const read = (value: PostLike) => platformStates(value, NOW).map(({ platform, label, tone, url }) => [platform, label, tone, url]);
  test("what asks the most of a person wins, and the feed's link is the platform's", () => {
    expect(read(post([target("instagram", "published", { postUrl: "https://ig/p/1" }), target("facebook", "needs_action")]))).toEqual([["instagram", "Tayang", "success", "https://ig/p/1"], ["facebook", "Perlu dicek", "warning", null]]);
    const withStory = post([target("instagram", "published", { postUrl: "https://ig/p/1" }), target("instagram", "failed", { options: { storyOf: "instagram_published" } })]);
    expect(read(withStory)).toEqual([["instagram", "Gagal", "danger", "https://ig/p/1"]]);
  });
  test("a queue with a time ahead is a schedule", () => {
    expect(read(post([target("instagram", "queued")], { scheduledAt: at(3) }))[0][1]).toBe("Terjadwal");
    expect(read(post([target("instagram", "queued")]))[0][1]).toBe("Dalam antrean");
    expect(read(post([target("instagram", "queued")], { scheduledAt: at(-1) }))[0][1]).toBe("Dalam antrean");
  });
  test("the time it goes out, went out, or was made", () => {
    expect(postTime(post([target("instagram", "queued")], { scheduledAt: at(3) }), NOW)).toEqual({ kind: "scheduled", at: at(3) });
    expect(postTime(post([target("instagram", "published", { publishedAt: at(-2) }), target("facebook", "published", { publishedAt: at(-1) })]), NOW)).toEqual({ kind: "published", at: at(-1) });
    expect(postTime(post([target("instagram", "failed")]), NOW).kind).toBe("created");
  });
  test("a name for every post", () => {
    expect([postTitle(post([], { title: " Judul konten " })), postTitle(post([])), postTitle(post([], { caption: " \n " }))]).toEqual(["Judul konten", "Baris pertama", "Tanpa caption"]);
  });
  test("only recent trouble opens by itself", () => {
    expect(needsLook(post([target("facebook", "failed")]), NOW)).toBe(true);
    expect(needsLook(post([target("facebook", "failed", { updatedAt: at(-24 * 15) })]), NOW)).toBe(false);
    expect(needsLook(post([target("facebook", "published")]), NOW)).toBe(false);
  });
});

describe("the list the server makes", () => {
  const db = new Database(":memory:");
  db.exec("CREATE TABLE social_posts (id, workspace_id, caption, created_at); CREATE TABLE publications (id, post_id, content_id, status); CREATE TABLE contents (id, title)");
  const add = (id: string, day: number, statuses: string[], { caption = `Caption ${id}`, title = "", workspace = "ws" } = {}) => {
    db.query("INSERT INTO social_posts VALUES (?,?,?,?)").run(id, workspace, caption, `2026-12-${String(day).padStart(2, "0")} 05:00:00`);
    if (title) db.query("INSERT INTO contents VALUES (?,?)").run(`c_${id}`, title);
    statuses.forEach((status, index) => db.query("INSERT INTO publications VALUES (?,?,?,?)").run(`${id}_${index}`, id, title ? `c_${id}` : null, status));
  };
  add("tayang", 20, ["published", "published"], { title: "Trailer Zelda" }); add("sebagian", 21, ["published", "needs_action"], { title: "Loki" }); add("gagal", 19, ["failed"]);
  add("jadwal", 22, ["queued"], { caption: "Diskon 100% hari ini" }); add("dikirim", 23, ["published", "processing"]); add("batal", 18, ["cancelled"]); add("separuh", 17, ["published", "cancelled"]); add("tetangga", 23, ["published"], { workspace: "lain" });
  const run = (query: { toSQL(): { sql: string; params: unknown[] } }) => { const { sql, params } = query.toSQL(); return db.query(sql).values(...(params as any[])) as any[][]; };
  const list = (change: object = {}) => run(buildPostListQueries({ workspaceId: "ws", ...change }).ids).map(([id]) => id);
  const counts = (change: object = {}) => run(buildPostListQueries({ workspaceId: "ws", ...change }).counts)[0].map(Number);

  test("newest first; each post is in one view, and the counts say the same", () => {
    expect(list()).toEqual(["dikirim", "jadwal", "sebagian", "tayang", "gagal", "batal", "separuh"]);
    expect([list({ view: "scheduled" }), list({ view: "trouble" }), list({ view: "live" })]).toEqual([["dikirim", "jadwal"], ["sebagian", "gagal"], ["tayang", "separuh"]]);
    expect(counts()).toEqual([7, 2, 2, 2]);
  });
  test("search reads the caption and the content's title, wildcards as typed", () => {
    expect([list({ q: "zelda" }), list({ q: "100%" }), list({ q: "%" }), list({ q: "caption gagal" })]).toEqual([["tayang"], ["jadwal"], ["jadwal"], ["gagal"]]);
    expect(counts({ q: "loki" })).toEqual([1, 0, 1, 0]);
  });
  test("one more than asked for says there are more", () => {
    expect(list({ limit: 2 })).toHaveLength(3);
  });
  test("an unknown view in the address is Semua", () => {
    expect(["live", "trouble", "x", null].map(parsePostView)).toEqual(["live", "trouble", "all", "all"]);
  });
});
