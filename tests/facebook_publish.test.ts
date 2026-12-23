import { afterAll, describe, expect, test } from "bun:test";
import { mkdtempSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { fakeGraph, type Call } from "./helpers/fake-graph";
import { FACEBOOK_COPY, facebookReelFits, publishToFacebook, type FacebookPublishInput } from "../packages/publishing/src/facebook";
import type { MetaSecret } from "../packages/publishing/src/meta";

// Posts to a Facebook Page through Meta's API: which call each kind makes, and what every failure means.
const secret: MetaSecret = { method: "meta_token", pageAccessToken: "EAAsecretTOKEN", pageId: "P1", igUserId: "178", graphVersion: "v26.0" };
// Real files: Ngomten sends the bytes. Facebook never fetches from this site (its robots.txt may forbid it).
const dir = mkdtempSync(join(tmpdir(), "ngomten-fb-"));
afterAll(() => rmSync(dir, { recursive: true, force: true }));
const VIDEO = "0123456789abcdefghijklmnopqrstuvwxyz";
writeFileSync(join(dir, "v.mp4"), VIDEO);
for (const n of [1, 2, 3]) writeFileSync(join(dir, `a${n}.jpg`), `jpeg ${n}`);
const img = (n = 1) => ({ path: join(dir, `a${n}.jpg`), type: "image" as const });
const vid = (duration = 40, size = { width: 1080, height: 1920 }) => ({ path: join(dir, "v.mp4"), type: "video" as const, duration, fps: 30, ...size });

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
    // A long video in pieces of 10 bytes, as Facebook asks for them.
    "POST /P1/videos": (call) => {
      const at = Number(call.body?.get("start_offset") || 0) + (call.files.video_file_chunk?.size || 0);
      const next = { start_offset: String(at), end_offset: String(Math.min(at + 10, VIDEO.length)) };
      const step = call.body?.get("upload_phase");
      return { json: step === "start" ? { upload_session_id: "U1", video_id: "V1", ...next } : step === "transfer" ? next : { success: true } };
    },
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
  test("Reels: start, the file, finish, wait until it is out, permalink", async () => {
    const g = pageFor();
    const result = await run(g, { kind: "reels", media: [vid()], caption: "Halo #anime" });
    expect(result).toEqual({ outcome: "published", result: { id: "V1", url: "https://www.facebook.com/reel/V1/" } });
    expect(steps(g)).toEqual(["POST /P1/video_reels", "POST /video-upload/v26.0/V1", "GET /V1", "POST /P1/video_reels", "GET /V1", "GET /V1"]);
    const finish = g.calls[3].body!;
    expect([finish.get("upload_phase"), finish.get("video_id"), finish.get("video_state"), finish.get("description")]).toEqual(["finish", "V1", "PUBLISHED", "Halo #anime"]);
  });

  test("Reels and Story: the video itself is sent, never an address to fetch it from; the token only in Authorization", async () => {
    for (const kind of ["reels", "story"] as const) {
      const g = pageFor();
      await run(g, { kind, media: [vid()], caption: "" });
      const upload = g.calls[1];
      expect(await upload.raw!.text()).toBe(VIDEO);
      expect([upload.headers.get("offset"), upload.headers.get("file_size"), upload.headers.get("authorization")]).toEqual(["0", String(VIDEO.length), "OAuth EAAsecretTOKEN"]);
      expect(upload.headers.has("file_url")).toBe(false);
      expect(upload.url).not.toContain("EAA");
    }
  });

  test("no call hands Facebook an address of this site, and no file name shows where it is stored", async () => {
    const posts: FacebookPublishInput[] = [
      { kind: "reels", media: [vid()], caption: "" }, { kind: "reels", media: [vid(108)], caption: "" }, { kind: "story", media: [vid()], caption: "" },
      { kind: "story", media: [img()], caption: "" }, { kind: "photo", media: [img()], caption: "" }, { kind: "carousel", media: [img(1), img(2)], caption: "" },
    ];
    for (const post of posts) {
      const g = pageFor();
      expect((await run(g, post)).outcome).toBe("published");
      for (const call of g.calls) {
        expect([call.body?.has("url") ?? false, call.body?.has("file_url") ?? false]).toEqual([false, false]);
        for (const file of Object.values(call.files)) expect(file.name).not.toContain("/");
      }
    }
  });

  test("a file that is gone stops the post before anything is sent", async () => {
    const g = pageFor();
    const result = await run(g, { kind: "carousel", media: [img(1), { path: join(dir, "hilang.jpg"), type: "image" }], caption: "" });
    expect(result).toEqual({ outcome: "failed", message: FACEBOOK_COPY.fileGone });
    expect(g.calls).toHaveLength(0);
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
    const sent = g.calls.filter((c) => c.url.includes("/P1/videos"));
    expect(sent.map((c) => c.body?.get("upload_phase"))).toEqual(["start", "transfer", "transfer", "transfer", "transfer", "finish"]);
    expect(sent[0].body?.get("file_size")).toBe(String(VIDEO.length));
    // In order, whole, and no piece larger than Facebook asked for.
    const pieces = await Promise.all(sent.slice(1, -1).map((c) => c.files.video_file_chunk.text()));
    expect([pieces.join(""), Math.max(...pieces.map((piece) => piece.length))]).toEqual([VIDEO, 10]);
    expect(sent.slice(1).every((c) => c.body?.get("upload_session_id") === "U1")).toBe(true);
    expect(sent.at(-1)!.body?.get("description")).toBe("Panjang");
    expect(sent.every((c) => new URL(c.url).hostname === "graph-video.facebook.com")).toBe(true);
  });

  test("a long video cut off while uploading was never posted; an upload that stops moving ends", async () => {
    const start = { json: { upload_session_id: "U1", video_id: "V1", start_offset: "0", end_offset: "10" } };
    const long: FacebookPublishInput = { kind: "reels", media: [vid(108)], caption: "" };
    const lost = pageFor(undefined, { "POST /P1/videos": (call) => (call.body?.get("upload_phase") === "start" ? start : new TypeError("fetch failed")) });
    expect((await run(lost, long)).outcome).toBe("retry");
    const stuck = pageFor(undefined, { "POST /P1/videos": () => start });
    expect(await run(stuck, long)).toEqual({ outcome: "failed", message: FACEBOOK_COPY.stuck });
    expect(stuck.calls).toHaveLength(2);
    const unclear = pageFor(undefined, { "POST /P1/videos": (call) => (call.body?.get("upload_phase") === "finish" ? new TypeError("fetch failed") : { json: { upload_session_id: "U1", video_id: "V1", start_offset: "36", end_offset: "36" } }) });
    expect((await run(unclear, long)).outcome).toBe("uncertain");
  });

  test("what fits a Facebook Reels", () => {
    expect(facebookReelFits(vid(90))).toBe(true);
    expect(facebookReelFits(vid(91))).toBe(false);
    expect(facebookReelFits(vid(2))).toBe(false);
    expect(facebookReelFits(vid(30, { width: 1080, height: 1350 }))).toBe(true);
    expect(facebookReelFits(vid(30, { width: 480, height: 854 }))).toBe(false);
    expect(facebookReelFits(vid(30, { width: 1000, height: 3000 }))).toBe(false);
    // Unknown length: the normal video way takes any length.
    expect(facebookReelFits({ path: "x", type: "video" })).toBe(false);
  });

  test("a photo with its caption; the post's own link", async () => {
    const g = pageFor();
    expect(await run(g, { kind: "photo", media: [img()], caption: "Baris 1\nBaris 2" })).toEqual({ outcome: "published", result: { id: "P1_9", url: "https://www.facebook.com/P1/posts/9" } });
    expect([g.calls[0].files.source.name, g.calls[0].files.source.type, await g.calls[0].files.source.text()]).toEqual(["a1.jpg", "image/jpeg", "jpeg 1"]);
    // The request sets its own multipart boundary.
    expect(g.calls[0].contentType).toBeNull();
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
