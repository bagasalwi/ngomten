import { describe, expect, test } from "bun:test";
import { fakeGraph, type Call } from "./helpers/fake-graph";
import { FACEBOOK_COPY, facebookReelFits, publishToFacebook, type FacebookPublishInput } from "../packages/publishing/src/facebook";
import type { MetaSecret } from "../packages/publishing/src/meta";

// Posts to a Facebook Page through Meta's API: which call each kind makes, and what every failure means.
const secret: MetaSecret = { method: "meta_token", pageAccessToken: "EAAsecretTOKEN", pageId: "P1", igUserId: "178", graphVersion: "v26.0" };
const img = (n = 1) => ({ url: `https://app.example/api/social/media/t${n}/a${n}.jpg`, type: "image" as const });
const vid = (duration = 40, size = { width: 1080, height: 1920 }) => ({ url: "https://app.example/api/social/media/v/v.mp4", type: "video" as const, duration, fps: 30, ...size });

function clock() {
  let t = new Date("2026-12-22T10:00:00Z").getTime();
  return { now: () => new Date(t), sleep: async (ms: number) => { t += ms; } };
}
const uploaded = { video_status: "upload_complete", uploading_phase: { status: "complete" }, processing_phase: { status: "not_started" } };
const live = { video_status: "ready", uploading_phase: { status: "complete" }, processing_phase: { status: "complete" }, publishing_phase: { status: "complete", publish_status: "published" } };

/** A Page that accepts everything; GET /V1 answers `statuses` in turn, then its permalink. */
function pageFor(statuses: any[] = [uploaded, live], extra: Record<string, (call: Call) => any> = {}) {
  let n = 0, photos = 0;
  const phase = (edge: string) => (call: Call) => call.body?.get("upload_phase") === "start"
    ? { json: { video_id: "V1", upload_url: "https://rupload.facebook.com/video-upload/v26.0/V1" } }
    : { json: { success: true, ...(edge === "video_stories" ? { post_id: "S1" } : {}) } };
  return fakeGraph({
    "POST /P1/video_reels": phase("video_reels"),
    "POST /P1/video_stories": phase("video_stories"),
    "POST /video-upload/v26.0/V1": () => ({ json: { success: true } }),
    "POST /P1/videos": () => ({ json: { id: "V1" } }),
    "GET /V1": (call) => (call.url.includes("permalink_url") ? { json: { id: "V1", permalink_url: "/reel/V1/" } } : { json: { id: "V1", status: statuses[Math.min(n++, statuses.length - 1)] } }),
    "POST /P1/photos": (call) => (call.body?.get("published") === "false" ? { json: { id: `PH${++photos}` } } : { json: { id: "PH1", post_id: "P1_9" } }),
    "POST /P1/feed": () => ({ json: { id: "P1_10" } }),
    "POST /P1/photo_stories": () => ({ json: { success: true, post_id: "S2" } }),
    "GET /P1/stories": () => ({ json: { data: [{ post_id: "S0", url: "https://facebook.com/stories/0" }, { post_id: "S2", url: "https://facebook.com/stories/2" }, { post_id: "S1", url: "https://facebook.com/stories/1" }] } }),
    "GET /P1_9": () => ({ json: { id: "P1_9", permalink_url: "https://www.facebook.com/P1/posts/9" } }),
    "GET /P1_10": () => ({ json: { id: "P1_10", permalink_url: "https://www.facebook.com/P1/posts/10" } }),
    ...extra,
  });
}
const run = (g: ReturnType<typeof fakeGraph>, input: FacebookPublishInput, more: Record<string, unknown> = {}) => publishToFacebook(secret, input, { fetch: g.fetch, env: {}, ...clock(), ...more });
const steps = (g: ReturnType<typeof fakeGraph>) => g.calls.map((c) => `${c.method} ${new URL(c.url).pathname.replace(/^\/v[\d.]+(?=\/)/, "")}`);
const refuse = (code: number, message = "no", more: Record<string, unknown> = {}) => () => ({ status: 400, json: { error: { message, code, ...more } } });

describe("publishing to a Facebook Page", () => {
  test("Reels: start, Meta downloads the file, finish, wait until it is out, permalink", async () => {
    const g = pageFor();
    const result = await run(g, { kind: "reels", media: [vid()], caption: "Halo #anime" });
    expect(result).toEqual({ outcome: "published", result: { id: "V1", url: "https://www.facebook.com/reel/V1/" } });
    expect(steps(g)).toEqual(["POST /P1/video_reels", "POST /video-upload/v26.0/V1", "GET /V1", "POST /P1/video_reels", "GET /V1", "GET /V1"]);
    const finish = g.calls[3].body!;
    expect([finish.get("upload_phase"), finish.get("video_id"), finish.get("video_state"), finish.get("description")]).toEqual(["finish", "V1", "PUBLISHED", "Halo #anime"]);
  });

  test("the upload names the file in a header, with the token only in Authorization", async () => {
    let headers: Headers | null = null;
    const g = pageFor();
    const fetch = (async (input: any, init?: RequestInit) => { if (String(input).includes("rupload")) headers = new Headers(init?.headers); return g.fetch(input, init); }) as typeof globalThis.fetch;
    await publishToFacebook(secret, { kind: "reels", media: [vid()], caption: "" }, { fetch, env: {}, ...clock() });
    expect(headers!.get("file_url")).toBe(vid().url);
    expect(headers!.get("authorization")).toBe("OAuth EAAsecretTOKEN");
    expect(g.calls[1].url).not.toContain("EAA");
  });

  test("an upload address outside facebook.com never gets the token", async () => {
    const g = pageFor(undefined, { "POST /P1/video_reels": () => ({ json: { video_id: "V1", upload_url: "https://evil.example/video-upload/V1" } }) });
    const result = await run(g, { kind: "reels", media: [vid()], caption: "" });
    expect(result.outcome).toBe("failed");
    expect(g.calls).toHaveLength(1);
  });

  test("a video over 90 seconds goes out as a normal video", async () => {
    const g = pageFor([{ video_status: "processing", processing_phase: { status: "in_progress" } }, live]);
    const result = await run(g, { kind: "reels", media: [vid(108)], caption: "Panjang" });
    expect(result.outcome).toBe("published");
    expect(steps(g)[0]).toBe("POST /P1/videos");
    expect(g.calls[0].body?.get("file_url")).toBe(vid().url);
    expect(g.calls[0].body?.get("description")).toBe("Panjang");
  });

  test("what fits a Facebook Reels", () => {
    expect(facebookReelFits(vid(90))).toBe(true);
    expect(facebookReelFits(vid(91))).toBe(false);
    expect(facebookReelFits(vid(2))).toBe(false);
    expect(facebookReelFits(vid(30, { width: 1080, height: 1350 }))).toBe(true);
    expect(facebookReelFits(vid(30, { width: 480, height: 854 }))).toBe(false);
    expect(facebookReelFits(vid(30, { width: 1000, height: 3000 }))).toBe(false);
    // Unknown length: the normal video way takes any length.
    expect(facebookReelFits({ url: "x", type: "video" })).toBe(false);
  });

  test("a photo with its caption; the post's own link", async () => {
    const g = pageFor();
    expect(await run(g, { kind: "photo", media: [img()], caption: "Baris 1\nBaris 2" })).toEqual({ outcome: "published", result: { id: "P1_9", url: "https://www.facebook.com/P1/posts/9" } });
    expect(g.calls[0].body?.get("url")).toBe(img().url);
    expect(g.calls[0].body?.get("caption")).toBe("Baris 1\nBaris 2");
    expect(g.calls[0].body?.has("published")).toBe(false);
  });

  test("a carousel is one post with all its photos, in order", async () => {
    const g = pageFor();
    const result = await run(g, { kind: "carousel", media: [img(1), img(2), img(3)], caption: "Isi" });
    expect(result).toMatchObject({ outcome: "published", result: { id: "P1_10" } });
    const feed = g.calls.find((c) => c.url.includes("/P1/feed"))!.body!;
    expect([0, 1, 2].map((i) => JSON.parse(feed.get(`attached_media[${i}]`)!))).toEqual([{ media_fbid: "PH1" }, { media_fbid: "PH2" }, { media_fbid: "PH3" }]);
    expect(feed.get("message")).toBe("Isi");
  });

  test("Story: a picture and a video, each with its story link and no caption", async () => {
    const photo = pageFor();
    expect(await run(photo, { kind: "story", media: [img()], caption: "" })).toEqual({ outcome: "published", result: { id: "S2", url: "https://facebook.com/stories/2" } });
    expect(photo.calls[1].body?.get("photo_id")).toBe("PH1");
    const video = pageFor();
    expect(await run(video, { kind: "story", media: [vid()], caption: "" })).toEqual({ outcome: "published", result: { id: "S1", url: "https://facebook.com/stories/1" } });
    expect(steps(video)[0]).toBe("POST /P1/video_stories");
    expect(video.calls.some((c) => c.body?.has("description"))).toBe(false);
  });

  test("a link that can't be read never undoes the post", async () => {
    const g = pageFor(undefined, { "GET /P1_9": refuse(100) });
    expect(await run(g, { kind: "photo", media: [img()], caption: "" })).toEqual({ outcome: "published", result: { id: "P1_9", url: "https://www.facebook.com/P1_9" } });
  });
});

describe("when Facebook says no, or nothing", () => {
  const photo: FacebookPublishInput = { kind: "photo", media: [img()], caption: "x" };
  const reel: FacebookPublishInput = { kind: "reels", media: [vid()], caption: "x" };

  test("an ended token, a missing permission and a blocked Page are account problems", async () => {
    expect(await run(pageFor(undefined, { "POST /P1/photos": refuse(190) }), photo)).toMatchObject({ outcome: "account", accountStatus: "needs_login", message: FACEBOOK_COPY.tokenEnded });
    expect(await run(pageFor(undefined, { "POST /P1/photos": refuse(200) }), photo)).toMatchObject({ outcome: "account", accountStatus: "needs_login", message: FACEBOOK_COPY.noPermission });
    expect(await run(pageFor(undefined, { "POST /P1/photos": refuse(368) }), photo)).toMatchObject({ outcome: "account", accountStatus: "restricted" });
  });

  test("a rate limit tries again; any other refusal fails with Meta's reason", async () => {
    expect((await run(pageFor(undefined, { "POST /P1/photos": refuse(613) }), photo)).outcome).toBe("retry");
    const refused = await run(pageFor(undefined, { "POST /P1/photos": refuse(100, "Invalid parameter", { error_user_msg: "Gambar terlalu besar." }) }), photo);
    expect(refused).toMatchObject({ outcome: "failed", message: "Facebook menolak post ini: Gambar terlalu besar." });
  });

  test("no answer before publishing tries again; after it, a person checks", async () => {
    expect((await run(pageFor(undefined, { "POST /P1/video_reels": () => new TypeError("fetch failed") }), reel)).outcome).toBe("retry");
    const g = pageFor(undefined, { "POST /P1/video_reels": (call) => (call.body?.get("upload_phase") === "start" ? { json: { video_id: "V1", upload_url: "https://rupload.facebook.com/video-upload/v26.0/V1" } } : new TypeError("fetch failed")) });
    expect(await run(g, reel)).toMatchObject({ outcome: "uncertain", message: FACEBOOK_COPY.unclear });
    expect((await run(pageFor(undefined, { "POST /P1/photos": () => new TypeError("fetch failed") }), photo)).outcome).toBe("uncertain");
  });

  test("Meta's own unknown error: again before publishing, a person after it", async () => {
    expect((await run(pageFor(undefined, { "POST /P1/video_reels": refuse(2) }), reel)).outcome).toBe("retry");
    expect((await run(pageFor(undefined, { "POST /P1/photos": refuse(1) }), photo)).outcome).toBe("uncertain");
  });

  test("a video Facebook could not process was never posted", async () => {
    const broken = { video_status: "error", processing_phase: { status: "error", error: { message: "Unsupported codec" } } };
    expect(await run(pageFor([uploaded, broken]), reel)).toMatchObject({ outcome: "failed", message: "Facebook gagal memproses video: Unsupported codec" });
    expect((await run(pageFor([{ video_status: "upload_failed" }]), reel)).outcome).toBe("failed");
  });

  test("a status that can't be read for a moment is not a failure", async () => {
    let n = 0;
    const g = pageFor(undefined, { "GET /V1": (call) => (call.url.includes("permalink_url") ? { json: { permalink_url: "/reel/V1/" } } : [{ json: { status: uploaded } }, new TypeError("reset"), { status: 500, json: { error: { message: "x", code: 2 } } }, { json: { status: live } }][Math.min(n++, 3)]) });
    expect((await run(g, reel)).outcome).toBe("published");
  });

  test("still processing after the wait: posted or not is for a person to see", async () => {
    const g = pageFor([uploaded, { video_status: "processing", processing_phase: { status: "in_progress" } }]);
    expect(await run(g, reel, { pollTimeoutMs: 60_000 })).toMatchObject({ outcome: "uncertain", message: FACEBOOK_COPY.processing });
  });

  test("the file never arrived in time: nothing was posted", async () => {
    const g = pageFor([{ video_status: "uploading", uploading_phase: { status: "in_progress" } }]);
    expect(await run(g, reel, { pollTimeoutMs: 60_000 })).toMatchObject({ outcome: "failed", message: FACEBOOK_COPY.stuck });
    expect(steps(g).filter((s) => s === "POST /P1/video_reels")).toHaveLength(1);
  });

  test("the token never leaves in a result", async () => {
    const g = pageFor(undefined, { "POST /video-upload/v26.0/V1": () => ({ status: 400, json: { debug_info: { type: "ProcessingFailedError", message: "bad OAuth EAAsecretTOKEN" } } }) });
    const result = await run(g, reel);
    expect(result.outcome).toBe("failed");
    expect(JSON.stringify(result)).not.toContain("EAAsecretTOKEN");
  });

  test("a carousel with a video is refused before anything is sent", async () => {
    const g = pageFor();
    expect(await run(g, { kind: "carousel", media: [img(), vid()], caption: "" })).toMatchObject({ outcome: "failed", message: FACEBOOK_COPY.carouselVideo });
    expect(g.calls).toHaveLength(0);
  });
});
