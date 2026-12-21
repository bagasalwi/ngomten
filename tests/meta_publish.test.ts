import { describe, expect, test } from "bun:test";
import { fakeGraph, type Call } from "./helpers/fake-graph";
import { metaQuota, publishWithMeta, type MetaPublishInput, type MetaSecret } from "../packages/publishing/src/meta";

const secret: MetaSecret = { method: "meta_token", pageAccessToken: "EAAsecretTOKEN", pageId: "P1", igUserId: "178", graphVersion: "v25.0" };
const img = (n = 1) => ({ url: `https://app.example/api/social/media/t${n}/a${n}.jpg`, type: "image" as const });
const vid = (n = 1) => ({ url: `https://app.example/api/social/media/v${n}/v${n}.mp4`, type: "video" as const });

function clock() {
  let t = new Date("2026-12-21T10:00:00Z").getTime();
  return { now: () => new Date(t), sleep: async (ms: number) => { t += ms; } };
}

/** Container ids C1, C2… from POST /178/media; each container answers its statuses in turn. */
function graphFor(statuses: Record<string, string[]> = {}, extra: Record<string, (call: Call) => any> = {}) {
  let n = 0;
  const seen: Record<string, number> = {};
  const status = (id: string) => () => {
    const list = statuses[id] || ["FINISHED"];
    const i = Math.min(seen[id] = (seen[id] ?? -1) + 1, list.length - 1);
    return { json: { status_code: list[i], status: list[i] === "ERROR" ? "Error: Media download has failed." : list[i], id } };
  };
  const table: Record<string, (call: Call) => any> = {
    "POST /178/media": () => ({ json: { id: `C${++n}` } }),
    "POST /178/media_publish": () => ({ json: { id: "M1" } }),
    "GET /M1": () => ({ json: { id: "M1", permalink: "https://www.instagram.com/p/ABC/", shortcode: "ABC" } }),
    ...extra,
  };
  for (let i = 1; i <= 25; i++) table[`GET /C${i}`] ??= status(`C${i}`);
  return fakeGraph(table);
}

const run = (g: ReturnType<typeof fakeGraph>, input: MetaPublishInput, more: Record<string, unknown> = {}) =>
  publishWithMeta(secret, input, { fetch: g.fetch, env: {}, ...clock(), ...more });

describe("publishing through Meta", () => {
  test("photo with collaborators: create, poll, publish, permalink", async () => {
    const g = graphFor({ C1: ["IN_PROGRESS", "FINISHED"] });
    const result = await run(g, { kind: "photo", media: [img()], caption: "Halo", collaborators: ["ngobrolinkultur"] });
    expect(result).toMatchObject({ outcome: "published", result: { id: "M1", code: "ABC", url: "https://www.instagram.com/p/ABC/" } });
    const steps = g.calls.map((c) => `${c.method} ${new URL(c.url).pathname.replace(/^\/v[\d.]+/, "")}`);
    expect(steps).toEqual(["POST /178/media", "GET /C1", "GET /C1", "POST /178/media_publish", "GET /M1"]);
    expect(g.calls[0].body?.get("image_url")).toBe(img().url);
    expect(g.calls[0].body?.get("caption")).toBe("Halo");
    expect(JSON.parse(g.calls[0].body?.get("collaborators") || "[]")).toEqual(["ngobrolinkultur"]);
    expect(g.calls[3].body?.get("creation_id")).toBe("C1");
  });

  test("collaborators normalised", async () => {
    const g = graphFor();
    await run(g, { kind: "photo", media: [img()], caption: "x", collaborators: ["@NgobrolinKultur", "x"] });
    expect(JSON.parse(g.calls[0].body?.get("collaborators") || "[]")).toEqual(["ngobrolinkultur", "x"]);
  });

  test("no collaborators field when there are none", async () => {
    const g = graphFor();
    await run(g, { kind: "photo", media: [img()], caption: "x", collaborators: [] });
    expect(g.calls[0].body?.has("collaborators")).toBe(false);
  });

  test("caption travels in the form body unchanged", async () => {
    const caption = ("Baris satu 🎌 #anime & more\nBaris dua @x\n\n").repeat(80).slice(0, 2200);
    const g = graphFor();
    await run(g, { kind: "photo", media: [img()], caption, collaborators: [] });
    expect(g.calls[0].body?.get("caption")).toBe(caption);
    expect(g.calls.some((c) => c.url.includes("caption="))).toBe(false);
  });

  test("carousel: children first, then the parent", async () => {
    const g = graphFor();
    const result = await run(g, { kind: "carousel", media: [img(1), img(2), vid(3)], caption: "Isi", collaborators: ["a"] });
    expect(result.outcome).toBe("published");
    const creates = g.calls.filter((c) => c.method === "POST" && c.url.includes("/178/media") && !c.url.includes("media_publish"));
    expect(creates).toHaveLength(4);
    expect(creates[0].body?.get("is_carousel_item")).toBe("true");
    expect(creates[0].body?.get("image_url")).toBe(img(1).url);
    expect(creates[2].body?.get("media_type")).toBe("VIDEO");
    expect(creates[2].body?.get("video_url")).toBe(vid(3).url);
    expect(creates[3].body?.get("media_type")).toBe("CAROUSEL");
    expect(creates[3].body?.get("children")).toBe("C1,C2,C3");
    expect(creates[3].body?.get("caption")).toBe("Isi");
    for (const id of ["C1", "C2", "C3", "C4"]) expect(g.calls.some((c) => c.method === "GET" && c.url.includes(`/${id}?`))).toBe(true);
    expect(creates.slice(0, 3).every((c) => !c.body?.has("caption") && !c.body?.has("collaborators"))).toBe(true);
  });

  test("reels shares to feed", async () => {
    const g = graphFor();
    await run(g, { kind: "reels", media: [vid()], caption: "R", collaborators: [] });
    expect(g.calls[0].body?.get("media_type")).toBe("REELS");
    expect(g.calls[0].body?.get("share_to_feed")).toBe("true");
    expect(g.calls[0].body?.get("video_url")).toBe(vid().url);
  });

  test("story never sends caption or collaborators", async () => {
    const g = graphFor();
    await run(g, { kind: "story", media: [img()], caption: "hi", collaborators: ["x"] });
    expect(g.calls[0].body?.get("media_type")).toBe("STORIES");
    expect(g.calls[0].body?.get("image_url")).toBe(img().url);
    expect(g.calls[0].body?.has("caption")).toBe(false);
    expect(g.calls[0].body?.has("collaborators")).toBe(false);
  });

  test("container stuck in progress fails without publishing", async () => {
    const g = graphFor({ C1: ["IN_PROGRESS"] });
    const result = await run(g, { kind: "reels", media: [vid()], caption: "R", collaborators: [] }, { pollTimeoutMs: 20_000 });
    expect(result.outcome).toBe("failed");
    expect(g.calls.some((c) => c.url.includes("media_publish"))).toBe(false);
  });

  test("container ERROR fails with Meta's status text", async () => {
    const g = graphFor({ C1: ["ERROR"] });
    const result = await run(g, { kind: "photo", media: [img()], caption: "x", collaborators: [] });
    expect(result.outcome).toBe("failed");
    expect(result.message).toContain("Media download has failed");
    expect(g.calls.some((c) => c.url.includes("media_publish"))).toBe(false);
  });

  test("expired token holds the account", async () => {
    const g = graphFor({}, { "POST /178/media": () => ({ status: 400, json: { error: { message: "Error validating access token", type: "OAuthException", code: 190 } } }) });
    const result = await run(g, { kind: "photo", media: [img()], caption: "x", collaborators: [] });
    expect(result).toMatchObject({ outcome: "account", accountStatus: "needs_login", message: "Token Meta kedaluwarsa atau dicabut. Hubungkan ulang dengan token baru." });
  });

  test("rate limit retries", async () => {
    const g = graphFor({}, { "POST /178/media": () => ({ status: 400, json: { error: { message: "Application request limit reached", code: 4 } } }) });
    const result = await run(g, { kind: "photo", media: [img()], caption: "x", collaborators: [] });
    expect(result).toMatchObject({ outcome: "retry", message: "Kuota API Instagram 24 jam habis; dicoba lagi otomatis." });
  });

  test("story on a non-Business account", async () => {
    const g = graphFor({}, { "POST /178/media": () => ({ status: 400, json: { error: { message: "The user is not an Instagram Business account", code: 10 } } }) });
    const result = await run(g, { kind: "story", media: [img()], caption: "", collaborators: [] });
    expect(result).toMatchObject({ outcome: "failed", storyUnsupported: true, message: "Story lewat API hanya untuk akun Instagram Business. Ubah jenis akun di aplikasi Instagram (Pengaturan → Jenis akun)." });
  });

  test("other refusal before publish fails with Meta's words, token masked", async () => {
    const g = graphFor({}, { "POST /178/media": () => ({ status: 400, json: { error: { message: "Invalid parameter", code: 100, error_user_msg: "Rasio gambar tidak didukung.", access_token: "EAAsecretTOKEN" } } }) });
    const result = await run(g, { kind: "photo", media: [img()], caption: "x", collaborators: [] });
    expect(result.outcome).toBe("failed");
    expect(result.message).toBe("Instagram menolak post ini: Rasio gambar tidak didukung.");
    expect(JSON.stringify(result)).not.toContain("EAAsecretTOKEN");
  });

  test("error after media_publish is uncertain", async () => {
    const server = graphFor({}, { "POST /178/media_publish": () => ({ status: 500, json: { error: { message: "Service temporarily unavailable", code: 2 } } }) });
    expect((await run(server, { kind: "photo", media: [img()], caption: "x", collaborators: [] })).outcome).toBe("uncertain");
    const network = graphFor({}, { "POST /178/media_publish": () => new TypeError("socket hang up") });
    expect((await run(network, { kind: "photo", media: [img()], caption: "x", collaborators: [] })).outcome).toBe("uncertain");
  });

  test("network failure before publish retries", async () => {
    const g = graphFor({}, { "POST /178/media": () => new TypeError("fetch failed") });
    expect((await run(g, { kind: "photo", media: [img()], caption: "x", collaborators: [] })).outcome).toBe("retry");
  });

  test("quota read", async () => {
    const g = fakeGraph({ "GET /178/content_publishing_limit": () => ({ json: { data: [{ quota_usage: 12, config: { quota_total: 100 } }] } }) });
    expect(await metaQuota(secret, { fetch: g.fetch, env: {} })).toEqual({ used: 12, limit: 100 });
    expect(g.calls[0].url).toContain("fields=config%2Cquota_usage");
  });
});
