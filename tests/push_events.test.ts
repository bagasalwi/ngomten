import { describe, expect, test } from "bun:test";
import { JobType } from "../packages/shared/src";
import { jobPushEvent, notifyAfterJob, socialPushEvent, type JobPushDeps, type SocialPushEvent } from "../apps/worker/src/push-events";
import { publishTarget, type SocialRepo, type TargetBundle } from "../apps/worker/src/social";
import { encryptSecret, type ServicePublishResult } from "../packages/publishing/src";

/** Which worker outcomes become which push notifications (the sending itself: push_notifications.test.ts). */

const contents: Record<string, any> = {
  cnt_ready: { id: "cnt_ready", title: "Zod kembali", workspaceId: "ws_a", createdBy: "usr_creator", contentStatus: "editing" },
  cnt_busy: { id: "cnt_busy", title: "Masih jalan", workspaceId: "ws_a", createdBy: "usr_creator", contentStatus: "preparing" },
  cnt_failed: { id: "cnt_failed", title: "https://x.com/a/status/1", workspaceId: "ws_a", createdBy: "usr_creator", contentStatus: "processing_failed" },
};
const outputs: Record<string, any> = {
  out_done: { id: "out_done", name: "Classic White Reel", type: "video", status: "rendered", contentId: "cnt_ready" },
  out_broken: { id: "out_broken", name: "Carousel — Classic White", type: "carousel", status: "failed", contentId: "cnt_ready" },
};
const deps: JobPushDeps = { content: async (id) => contents[id] ?? null, output: async (id) => outputs[id] ?? null };

describe("jobs", () => {
  test("CONTENT_PROCESS: Konten siap once the content is ready, nothing while it is not, gagal when it gave up", async () => {
    expect(await jobPushEvent(JobType.CONTENT_PROCESS, { contentId: "cnt_ready" }, true, deps)).toMatchObject({
      type: "content", userIds: ["usr_creator"], message: { title: "Zod kembali", url: "/content/cnt_ready" },
    });
    expect(await jobPushEvent(JobType.CONTENT_PROCESS, { contentId: "cnt_busy" }, true, deps)).toBeNull();
    const failed = await jobPushEvent(JobType.CONTENT_PROCESS, { contentId: "cnt_failed" }, false, deps);
    expect(failed?.message).toMatchObject({ title: "Konten baru", url: "/content/cnt_failed" });
    expect(failed?.message.body).toStartWith("Konten gagal diproses.");
    expect(await jobPushEvent(JobType.CONTENT_PROCESS, { contentId: "cnt_missing" }, true, deps)).toBeNull();
  });

  test("renders: selesai only when the output is rendered, gagal when the job gave up; who asked comes first", async () => {
    const done = await jobPushEvent(JobType.VIDEO_RENDER, { outputId: "out_done", requestedBy: "usr_editor" }, true, deps);
    expect(done).toMatchObject({ type: "render", userIds: ["usr_editor", "usr_creator"], message: { url: "/content/cnt_ready?output=out_done" } });
    expect(done?.message.body).toStartWith("Render selesai · Classic White Reel");
    expect(await jobPushEvent(JobType.CAROUSEL_RENDER, { outputId: "out_broken" }, true, deps)).toBeNull();
    const failed = await jobPushEvent(JobType.CAROUSEL_RENDER, { outputId: "out_broken" }, false, deps);
    expect(failed?.message.body).toStartWith("Render gagal · Carousel — Classic White");
    expect(failed?.userIds).toEqual([null, "usr_creator"]);
  });

  test("other jobs send nothing", async () => {
    expect(await jobPushEvent(JobType.METADATA_RESOLVE, { contentId: "cnt_ready" }, true, deps)).toBeNull();
    expect(await jobPushEvent(JobType.MEDIA_SLIM, {}, false, deps)).toBeNull();
  });

  test("notifyAfterJob returns at once and hands the event over in the background", async () => {
    const sent: any[] = [];
    let release!: () => void;
    const slow: JobPushDeps = { ...deps, content: (id) => new Promise((resolve) => { release = () => resolve(contents[id]); }) };
    expect(notifyAfterJob(JobType.CONTENT_PROCESS, { contentId: "cnt_ready" }, true, slow, (event) => sent.push(event))).toBeUndefined();
    expect(sent).toHaveLength(0);
    release();
    await new Promise((resolve) => setTimeout(resolve, 0));
    expect(sent).toHaveLength(1);
    // A lookup that fails is logged, never thrown into the job.
    notifyAfterJob(JobType.CONTENT_PROCESS, { contentId: "x" }, true, { ...deps, content: async () => { throw new Error("db"); } }, (event) => sent.push(event));
    await new Promise((resolve) => setTimeout(resolve, 0));
    expect(sent).toHaveLength(1);
  });
});

describe("publishing", () => {
  const details = { details: async () => ({ postCreatedBy: "usr_poster", contentTitle: "Zod kembali", contentCreatedBy: "usr_creator" }) };
  const base = { publicationId: "pub_1", postId: "sp_1", workspaceId: "ws_a", platform: "instagram", username: "mokultur", options: { kind: "photo" } };

  test("published and failed targets; the automatic Story only when it fails", async () => {
    expect(await socialPushEvent({ kind: "published", ...base }, details)).toMatchObject({ type: "publication", userIds: ["usr_poster", "usr_creator"], message: { body: "Post tayang di Instagram @mokultur." } });
    expect((await socialPushEvent({ kind: "failed", ...base, message: "Ditolak." }, details))?.message.body).toBe("Post gagal di Instagram @mokultur. Ditolak.");
    const story = { ...base, options: { kind: "story", storyOf: "pub_0" } };
    expect(await socialPushEvent({ kind: "published", ...story }, details)).toBeNull();
    expect((await socialPushEvent({ kind: "failed", ...story, message: "x" }, details))?.message.body).toStartWith("Story gagal");
  });

  const NOW = new Date("2026-10-28T10:00:00Z");
  const env = { SOCIAL_SECRETS_KEY: Buffer.alloc(32, 7).toString("base64"), SOCIAL_MIN_GAP_SECONDS: "0", SOCIAL_MAX_PER_HOUR: "0" };
  function run(reply: ServicePublishResult, account: Partial<TargetBundle["account"]> = {}, platform = "instagram", handler?: (event: SocialPushEvent) => void) {
    const bundle: TargetBundle = {
      target: { id: "pub_1", workspaceId: "ws_a", postId: "sp_1", platform, status: "queued", attempts: 0, options: { kind: platform === "tiktok" ? "video" : "photo" }, socialAccountId: "sa_1" },
      post: { id: "sp_1", workspaceId: "ws_a", caption: "Halo", media: { files: [{ storageKey: "content/x/a.png" }] } },
      account: { id: "sa_1", workspaceId: "ws_a", platform, username: "mokultur", status: "active", updatedAt: NOW, secretData: encryptSecret({ settings: {}, account: {} }, env), ...account },
    };
    const repo: SocialRepo = {
      load: async () => bundle, updateTarget: async () => {}, updateAccount: async () => {}, recentPublishes: async () => ({ count: 0, oldest: null, last: null }),
      enqueue: async () => {}, settlePost: async () => {}, localFiles: async (keys) => ({ paths: keys.map((key) => `/data/${key}`), cleanup: async () => {} }),
    };
    const events: SocialPushEvent[] = [];
    const service = { post: async () => reply, get: async () => ({}), delete: async () => ({}) };
    return { events, go: () => publishTarget({ publicationId: "pub_1" }, { repo, service: service as any, now: () => NOW, env, events: handler ?? ((event) => events.push(event)) }) };
  }

  test("publishTarget reports published, failed and 'perlu dicek'; a retry still queued reports nothing", async () => {
    const published = run({ outcome: "published", result: { id: "1", url: "u" } } as any);
    expect(await published.go()).toBe("published");
    expect(published.events).toMatchObject([{ kind: "published", publicationId: "pub_1", platform: "instagram", username: "mokultur" }]);
    const uncertain = run({ outcome: "uncertain", message: "Cek profil." } as any);
    await uncertain.go();
    expect(uncertain.events).toMatchObject([{ kind: "failed", needsCheck: true, message: "Cek profil." }]);
    const retry = run({ outcome: "failed", retryable: true, message: "sibuk" } as any, {}, "tiktok");
    expect(await retry.go()).toBe("queued:retry");
    expect(retry.events).toEqual([]);
  });

  test("Akun perlu login ulang once per transition: a working account whose session ends", async () => {
    const ended = run({ outcome: "account", accountStatus: "needs_login", message: "Sesi berakhir." } as any);
    await ended.go();
    expect(ended.events.map((event) => event.kind)).toEqual(["account_needs_login", "failed"]);
    expect(ended.events[0]).toMatchObject({ account: { id: "sa_1", workspaceId: "ws_a", platform: "instagram", username: "mokultur" } });
    // Already marked: the target is held before anything is sent, and no second account notification.
    const held = run({ outcome: "published" } as any, { status: "needs_login" });
    expect(await held.go()).toBe("wait:account");
    expect(held.events).toEqual([]);
    // Restricted is not "login ulang".
    const restricted = run({ outcome: "account", accountStatus: "restricted", message: "Dibatasi." } as any);
    await restricted.go();
    expect(restricted.events.map((event) => event.kind)).toEqual(["failed"]);
  });

  test("a notification handler that throws never breaks a publish", async () => {
    const published = run({ outcome: "published", result: { id: "1", url: "u" } } as any, {}, "instagram", () => { throw new Error("push down"); });
    expect(await published.go()).toBe("published");
    const ended = run({ outcome: "account", accountStatus: "needs_login", message: "Sesi berakhir." } as any, {}, "instagram", () => { throw new Error("push down"); });
    expect(await ended.go()).toBe("needs_action");
  });
});
