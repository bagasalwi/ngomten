import { describe, expect, test } from "bun:test";
import { publishTarget, type SocialRepo, type TargetBundle } from "../apps/worker/src/social";
import { decide, decryptSecret, encryptSecret, jsonObject, proxyHint, SocialServiceError, throttleWait, type ServicePublishResult } from "../packages/publishing/src";
import { META_COPY, MediaLinkConfigError, type MetaPublishResult } from "../packages/publishing/src";
import { storyPlan, storyShareSource } from "../apps/worker/src/social-meta";
import { flattenForTiktok, validateSocialMedia, socialMediaWarnings } from "../packages/shared/src/social-limits";

const env = { SOCIAL_SECRETS_KEY: Buffer.alloc(32, 7).toString("base64"), SOCIAL_MIN_GAP_SECONDS: "120", SOCIAL_MAX_PER_HOUR: "6" };
const NOW = new Date("2026-10-20T10:00:00Z");

describe("secrets at rest", () => {
  test("round trip, fresh IV per value, tamper and wrong key fail", () => {
    const a = encryptSecret({ password: "rahasia", settings: { sessionid: "x" } }, env);
    const b = encryptSecret({ password: "rahasia", settings: { sessionid: "x" } }, env);
    expect(a).not.toBe(b);
    expect(a).not.toContain("rahasia");
    expect(decryptSecret<any>(a, env).password).toBe("rahasia");
    const parts = a.split(":");
    parts[3] = parts[3].slice(0, -2) + (parts[3].endsWith("A") ? "B" : "A") + parts[3].slice(-1);
    expect(() => decryptSecret(parts.join(":"), env)).toThrow();
    expect(() => decryptSecret(a, { SOCIAL_SECRETS_KEY: Buffer.alloc(32, 9).toString("base64") })).toThrow();
  });
  test("key rotation: the old key still decrypts", () => {
    const old = Buffer.alloc(32, 1).toString("base64");
    const stored = encryptSecret({ v: 1 }, { SOCIAL_SECRETS_KEY: old });
    expect(decryptSecret<any>(stored, { SOCIAL_SECRETS_KEY: env.SOCIAL_SECRETS_KEY, SOCIAL_SECRETS_KEY_OLD: old }).v).toBe(1);
  });
  test("no key, no secrets", () => {
    expect(() => encryptSecret({}, {})).toThrow(/SOCIAL_SECRETS_KEY/);
  });
  test("proxy hints never show credentials", () => {
    expect(proxyHint("http://user:pass@1.2.3.4:8080")).toBe("1.2.3.4:8080");
    expect(proxyHint("1.2.3.4:8080:user:pass")).toBe("1.2.3.4:8080");
    expect(proxyHint(null)).toBeNull();
  });
});

describe("decisions", () => {
  const r = (o: Partial<ServicePublishResult>): ServicePublishResult => ({ outcome: "failed", ...o } as ServicePublishResult);
  test("Instagram is never retried automatically", () => {
    expect(decide("instagram", r({ outcome: "failed", retryable: true }), 1).target).toBe("failed");
    expect(decide("instagram", r({ outcome: "uncertain" }), 1).target).toBe("needs_action");
  });
  test("TikTok retries only retryable errors, with a limit", () => {
    const first = decide("tiktok", r({ retryable: true }), 1, NOW);
    expect(first.target).toBe("queued");
    expect(first.retryAt!.getTime() - NOW.getTime()).toBe(60_000);
    expect(decide("tiktok", r({ retryable: true }), 3).target).toBe("failed");
    expect(decide("tiktok", r({ retryable: false }), 1).target).toBe("failed");
    expect(decide("tiktok", r({ outcome: "uncertain" }), 1).target).toBe("needs_action");
  });
  test("account problems wait for a person and mark the account", () => {
    expect(decide("instagram", r({ outcome: "account", accountStatus: "restricted" }), 1)).toMatchObject({ target: "needs_action", account: "restricted" });
    expect(decide("tiktok", r({ outcome: "account", accountStatus: "needs_login" }), 1)).toMatchObject({ target: "needs_action", account: "needs_login" });
  });
  test("throttle: gap and hourly cap", () => {
    const base = { now: NOW, minGapSeconds: 120, maxPerHour: 2, recentCount: 0, oldestRecentAt: null, lastPublishedAt: null };
    expect(throttleWait(base)).toBe(0);
    expect(throttleWait({ ...base, lastPublishedAt: new Date(NOW.getTime() - 60_000) })).toBe(60_000);
    expect(throttleWait({ ...base, recentCount: 2, oldestRecentAt: new Date(NOW.getTime() - 50 * 60_000), lastPublishedAt: new Date(NOW.getTime() - 30 * 60_000) })).toBe(10 * 60_000);
  });
});

describe("media limits", () => {
  const jpg = { mimeType: "image/jpeg", bytes: 1_000_000, width: 1080, height: 1350 };
  const mp4 = { mimeType: "video/mp4", bytes: 20_000_000, width: 1080, height: 1920, duration: 45, fps: 30 };
  test("Instagram photo, carousel, reels and story", () => {
    expect(validateSocialMedia("instagram", "photo", [jpg], "Halo")).toEqual([]);
    expect(validateSocialMedia("instagram", "photo", [{ ...jpg, width: 1080, height: 1920 }], "")).toHaveLength(1); // taller than 4:5
    // Paused: sending a carousel ends the account's Instagram session (INSTAGRAM_CAROUSEL_PAUSED).
    expect(validateSocialMedia("instagram", "carousel", [jpg, jpg], "")[0]).toContain("Carousel Instagram sementara dimatikan");
    expect(validateSocialMedia("instagram", "reels", [mp4], "")).toEqual([]);
    expect(validateSocialMedia("instagram", "story", [{ ...mp4, duration: 75 }], "")[0]).toContain("1 menit");
    expect(validateSocialMedia("instagram", "photo", [jpg], "#a ".repeat(31))[0]).toContain("30 hashtag");
  });
  test("TikTok needs one video and a caption", () => {
    expect(validateSocialMedia("tiktok", "video", [mp4], "Halo")).toEqual([]);
    expect(validateSocialMedia("tiktok", "video", [jpg], "Halo")[0]).toContain("satu video");
    expect(validateSocialMedia("tiktok", "video", [mp4], " ")[0]).toContain("caption");
    expect(validateSocialMedia("tiktok", "video", [{ ...mp4, width: 300, height: 500 }], "x")[0]).toContain("360");
    expect(socialMediaWarnings("tiktok", [{ ...mp4, duration: 200 }])).toHaveLength(1);
  });
});

describe("publishing one target", () => {
  function bundle(over: Partial<{ target: Partial<TargetBundle["target"]>; account: Partial<TargetBundle["account"]> }> = {}): TargetBundle {
    return {
      target: { id: "pub_1", workspaceId: "ws_a", postId: "sp_1", platform: "instagram", status: "queued", attempts: 0, options: { kind: "photo" }, socialAccountId: "sa_1", ...over.target },
      post: { id: "sp_1", workspaceId: "ws_a", caption: "Halo", media: { files: [{ storageKey: "content/x/slide-01.png" }] } },
      account: { id: "sa_1", workspaceId: "ws_a", platform: "instagram", username: "mokultur", status: "active", updatedAt: NOW, connection: null,
        secretData: encryptSecret({ platform: "instagram", settings: { s: 1 }, password: "pw", proxy: null }, env), ...over.account },
    };
  }
  function harness(b: TargetBundle, reply: ServicePublishResult | Error, recent = { count: 0, oldest: null as Date | null, last: null as Date | null }) {
    const log: any = { targets: [] as any[], accounts: [] as any[], enqueued: [] as any[], calls: [] as any[], settled: 0 };
    const repo: SocialRepo = {
      load: async () => b,
      updateTarget: async (id, values) => { log.targets.push(values); },
      updateAccount: async (id, values) => { log.accounts.push(values); },
      recentPublishes: async () => recent,
      enqueue: async (platform, id, ws, at) => { log.enqueued.push({ platform, id, ws, at }); },
      settlePost: async () => { log.settled++; },
      localFiles: async (keys) => ({ paths: keys.map((key) => `/data/${key}`), cleanup: async () => {} }),
    };
    const service = {
      post: async (path: string, body: any) => { log.calls.push({ path, body }); if (reply instanceof Error) throw reply; return reply as any; },
      get: async () => ({}) as any, delete: async () => ({}) as any,
    };
    return { log, deps: { repo, service: service as any, now: () => NOW, env } };
  }

  test("published: URL saved, session re-encrypted, password sent only to the service", async () => {
    const { log, deps } = harness(bundle(), { outcome: "published", result: { id: "1", code: "ABC", url: "https://www.instagram.com/p/ABC/" }, settings: { s: 2 } });
    expect(await publishTarget({ publicationId: "pub_1", workspaceId: "ws_a" }, deps)).toBe("published");
    expect(log.calls[0].path).toBe("/ig/publish");
    expect(log.calls[0].body).toMatchObject({ files: ["/data/content/x/slide-01.png"], password: "pw", kind: "photo" });
    expect(log.targets.at(-1)).toMatchObject({ status: "published", postUrl: "https://www.instagram.com/p/ABC/" });
    const saved = log.accounts.find((a: any) => a.secretData);
    expect(decryptSecret<any>(saved.secretData, env).settings).toEqual({ s: 2 });
    expect(log.settled).toBe(1);
  });

  test("cancelled or already running targets are left alone", async () => {
    const { log, deps } = harness(bundle({ target: { status: "cancelled" } }), { outcome: "published" });
    expect(await publishTarget({ publicationId: "pub_1" }, deps)).toBe("skip:cancelled");
    expect(log.calls).toHaveLength(0);
  });

  test("a job for an older schedule skips once the post was moved later", async () => {
    const { log, deps } = harness(bundle({ target: { scheduledAt: new Date(NOW.getTime() + 3_600_000) } }), { outcome: "published" });
    expect(await publishTarget({ publicationId: "pub_1" }, deps)).toBe("skip:rescheduled");
    expect(log.calls).toHaveLength(0);
    const due = harness(bundle({ target: { scheduledAt: new Date(NOW.getTime() - 1000) } }), { outcome: "published", result: { id: "1", url: "u" } });
    expect(await publishTarget({ publicationId: "pub_1" }, due.deps)).toBe("published");
  });

  test("another workspace's account is refused before decrypting", async () => {
    const { log, deps } = harness(bundle({ account: { workspaceId: "ws_b" } }), { outcome: "published" });
    expect(await publishTarget({ publicationId: "pub_1", workspaceId: "ws_a" }, deps)).toBe("fail:workspace");
    expect(log.calls).toHaveLength(0);
  });

  test("a queued or held Instagram carousel is never sent while carousels are paused", async () => {
    const { log, deps } = harness(bundle({ target: { options: { kind: "carousel" } } }), { outcome: "published" });
    expect(await publishTarget({ publicationId: "pub_1" }, deps)).toBe("fail:carousel-paused");
    expect(log.calls).toHaveLength(0);
    expect(log.targets[0]).toMatchObject({ status: "failed" });
    expect(log.targets[0].error).toContain("Carousel Instagram sementara dimatikan");
  });

  test("an account that needs a login waits for a person", async () => {
    const { log, deps } = harness(bundle({ account: { status: "needs_login" } }), { outcome: "published" });
    expect(await publishTarget({ publicationId: "pub_1" }, deps)).toBe("wait:account");
    expect(log.targets[0].status).toBe("needs_action");
  });

  test("throttle defers without publishing", async () => {
    const { log, deps } = harness(bundle(), { outcome: "published" }, { count: 0, oldest: null, last: new Date(NOW.getTime() - 30_000) });
    expect(await publishTarget({ publicationId: "pub_1" }, deps)).toBe("defer:throttle");
    expect(log.calls).toHaveLength(0);
    expect(log.enqueued[0].at.getTime()).toBe(NOW.getTime() + 90_000 + 1000);
  });

  test("Instagram uncertain → needs action, no retry", async () => {
    const { log, deps } = harness(bundle(), { outcome: "uncertain", message: "cek profil" });
    expect(await publishTarget({ publicationId: "pub_1" }, deps)).toBe("needs_action");
    expect(log.enqueued).toHaveLength(0);
  });

  test("restricted account: target waits, account marked", async () => {
    const { log, deps } = harness(bundle(), { outcome: "account", accountStatus: "restricted", message: "tunggu" });
    expect(await publishTarget({ publicationId: "pub_1" }, deps)).toBe("needs_action");
    expect(log.accounts.some((a: any) => a.status === "restricted")).toBe(true);
  });

  test("TikTok retryable error is queued again", async () => {
    const b = bundle({ target: { platform: "tiktok", options: {} }, account: { platform: "tiktok", secretData: encryptSecret({ platform: "tiktok", account: { name: "x" } }, env) } });
    const { log, deps } = harness(b, { outcome: "failed", retryable: true, message: "upload" });
    expect(await publishTarget({ publicationId: "pub_1" }, deps)).toBe("queued:retry");
    expect(log.calls[0].path).toBe("/tt/publish");
    expect(log.enqueued).toHaveLength(1);
  });

  test("service down → retried; service timeout → needs action", async () => {
    const down = harness(bundle(), new SocialServiceError("Layanan publikasi tidak bisa dihubungi.", 503));
    expect(await publishTarget({ publicationId: "pub_1" }, down.deps)).toBe("queued:retry");
    const slow = harness(bundle(), new SocialServiceError("Layanan publikasi tidak menjawab tepat waktu.", 503));
    expect(await publishTarget({ publicationId: "pub_1" }, slow.deps)).toBe("needs_action");
  });

  test("a request the service refuses (4xx) failed before any upload: failed, not 'maybe online'", async () => {
    const refused = harness(bundle(), new SocialServiceError("Layanan publikasi menolak permintaan.", 422));
    expect(await publishTarget({ publicationId: "pub_1" }, refused.deps)).toBe("failed");
  });

  test("TikTok gets its own caption when the post has one, else the main caption", async () => {
    const ttAccount = { platform: "tiktok", secretData: encryptSecret({ platform: "tiktok", account: { name: "m" }, proxy: null }, env) };
    const own = harness(bundle({ target: { platform: "tiktok", options: { visibility: "public", caption: "Pendek #anime" } }, account: ttAccount as any }), { outcome: "published", result: { id: "7", url: "u" } });
    await publishTarget({ publicationId: "pub_1" }, own.deps);
    expect(own.log.calls[0]).toMatchObject({ path: "/tt/publish", body: { caption: "Pendek #anime" } });
    const main = harness(bundle({ target: { platform: "tiktok", options: { visibility: "public" } }, account: ttAccount as any }), { outcome: "published", result: { id: "7", url: "u" } });
    await publishTarget({ publicationId: "pub_1" }, main.deps);
    expect(main.log.calls[0].body.caption).toBe("Halo");
  });

  test("Bagikan juga ke Story: a published feed post queues its story; the story sends its own picture", async () => {
    const feed = harness(bundle({ target: { options: { kind: "photo", shareToStory: true } } }), { outcome: "published", result: { id: "3141", code: "C", url: "u" } });
    const shared: string[] = [];
    (feed.deps.repo as any).queueStoryShare = async (_bundle: unknown, mediaPk: string) => { shared.push(mediaPk); };
    expect(await publishTarget({ publicationId: "pub_1" }, feed.deps)).toBe("published");
    expect(shared).toEqual(["3141"]);
    const story = harness(bundle({ target: { options: { kind: "story", storyFile: "social/ws_a/story_pub_1.png", shareMediaPk: "3141" } } }), { outcome: "published", result: { id: "9", url: "" } });
    await publishTarget({ publicationId: "pub_1" }, story.deps);
    expect(story.log.calls[0].body).toMatchObject({ kind: "story", files: ["/data/social/ws_a/story_pub_1.png"], caption: "" });
    // A failing story never changes the feed post's result.
    const broken = harness(bundle({ target: { options: { kind: "photo", shareToStory: true } } }), { outcome: "published", result: { id: "1", url: "u" } });
    (broken.deps.repo as any).queueStoryShare = async () => { throw new Error("render failed"); };
    expect(await publishTarget({ publicationId: "pub_1" }, broken.deps)).toBe("published");
  });

  test("posts held for the account are marked, so they can be retried together", async () => {
    const waiting = harness(bundle({ account: { status: "needs_login" } as any }), { outcome: "published", result: { id: "1", url: "u" } });
    expect(await publishTarget({ publicationId: "pub_1" }, waiting.deps)).toBe("wait:account");
    expect(waiting.log.targets.at(-1)).toMatchObject({ status: "needs_action", responseMetadata: { held: "account" } });
    const ended = harness(bundle(), { outcome: "account", accountStatus: "needs_login", message: "Sesi Instagram berakhir." });
    expect(await publishTarget({ publicationId: "pub_1" }, ended.deps)).toBe("needs_action");
    expect(ended.log.targets.at(-1)).toMatchObject({ status: "needs_action", responseMetadata: { held: "account" } });
    const unsure = harness(bundle(), { outcome: "uncertain", message: "mungkin tayang" });
    await publishTarget({ publicationId: "pub_1" }, unsure.deps);
    expect(unsure.log.targets.at(-1).responseMetadata).toBeUndefined();
  });

  test("a caption as TikTok shows it: lines joined by one space", () => {
    expect(flattenForTiktok("Jujur, merinding.\n\nDi episode ini…\r\n  #aot  #anime \n")).toBe("Jujur, merinding. Di episode ini… #aot #anime");
    expect(flattenForTiktok("Anime/Film: AoT\nStudio: MAPPA\n\nSuka?\n© 2023 Studio\nUntuk hiburan.\n#aot\n#anime")).toBe("Anime/Film: AoT · Studio: MAPPA · Suka? © 2023 Studio · Untuk hiburan. #aot #anime");
    expect(flattenForTiktok("satu baris")).toBe("satu baris");
    expect(flattenForTiktok("\n\n")).toBe("");
  });

  test("JSON columns read back as text become objects", () => {
    expect(jsonObject('{"kind":"reels","shareToFacebook":true}')).toEqual({ kind: "reels", shareToFacebook: true });
    expect(jsonObject({ kind: "photo" })).toEqual({ kind: "photo" });
    expect(jsonObject(null)).toEqual({});
    expect(jsonObject("not json")).toEqual({});
    expect(jsonObject("[1]")).toEqual({});
  });
});

describe("Meta token accounts", () => {
  const metaSecret = { method: "meta_token", pageAccessToken: "EAAsecret", pageId: "P", igUserId: "178", graphVersion: "v25.0" };
  const files = [{ storageKey: "renders/x/slide-01.png", mimeType: "image/png" }];
  function tokenBundle(options: Record<string, any> = { kind: "photo" }, connection: string | null = "meta_token", media = files): TargetBundle {
    return {
      target: { id: "pub_1", workspaceId: "ws_a", postId: "sp_1", platform: "instagram", status: "queued", attempts: 0, options, socialAccountId: "sa_1" },
      post: { id: "sp_1", workspaceId: "ws_a", caption: "Halo", media: { files: media } },
      account: { id: "sa_1", workspaceId: "ws_a", platform: "instagram", username: "mokultur", status: "active", updatedAt: NOW, connection, secretData: encryptSecret(metaSecret, env) },
    };
  }
  type Opts = { quota?: { used: number; limit: number }; oldest24h?: Date | null; link?: (key: string) => string };
  function metaHarness(b: TargetBundle, reply: MetaPublishResult | Error, opts: Opts = {}) {
    const log: any = { targets: [], accounts: [], enqueued: [], service: [], meta: [], page: [], quota: 0, stories: [], storyUnsupported: [], prepared: [], cleaned: 0, settled: 0 };
    const repo: SocialRepo = {
      load: async () => b,
      updateTarget: async (_id, values) => { log.targets.push(values); },
      updateAccount: async (_id, values) => { log.accounts.push(values); },
      recentPublishes: async (_id, since) => (NOW.getTime() - since.getTime() > 2 * 3_600_000
        ? { count: 3, oldest: opts.oldest24h ?? null, last: null }
        : { count: 0, oldest: null, last: null }),
      enqueue: async (platform, id, ws, at) => { log.enqueued.push({ platform, id, ws, at }); },
      settlePost: async () => { log.settled++; },
      localFiles: async (keys) => ({ paths: keys.map((key) => `/data/${key}`), cleanup: async () => {} }),
      prepareMetaImages: async (_target, list, o) => {
        log.prepared.push({ list, o });
        return {
          files: list.map((file, i) => (String(file.mimeType).startsWith("video/") ? { storageKey: file.storageKey, type: "video" as const } : { storageKey: `social/ws_a/meta_pub_1_${i}.jpg`, type: "image" as const })),
          cleanup: async () => { log.cleaned++; },
        };
      },
      markStoryUnsupported: async (id) => { log.storyUnsupported.push(id); },
      queueStoryShare: async (_bundle, id, mode) => { log.stories.push({ id, mode }); },
    };
    const service = { post: async (path: string, body: any) => { log.service.push({ path, body }); return { outcome: "published" } as any; }, get: async () => ({}) as any, delete: async () => ({}) as any };
    const meta = {
      publish: async (secret: any, input: any) => { log.meta.push({ secret, input }); if (reply instanceof Error) throw reply; return reply; },
      publishPage: async (secret: any, input: any) => { log.page.push({ secret, input }); if (reply instanceof Error) throw reply; return reply; },
      quota: async () => { log.quota++; return opts.quota ?? { used: 0, limit: 100 }; },
      link: opts.link ?? ((key: string) => `https://x.example/api/social/media/T/${key.split("/").pop()}`),
    };
    return { log, deps: { repo, service: service as any, now: () => NOW, env, meta: meta as any } };
  }
  const published: MetaPublishResult = { outcome: "published", result: { id: "M1", code: "ABC", url: "https://www.instagram.com/p/ABC/" } };

  describe("Facebook targets", () => {
    const files = [{ storageKey: "renders/x/slide-01.png", mimeType: "image/png", width: 1080, height: 1440 }];
    const reel = [{ storageKey: "content/c/r.mp4", mimeType: "video/mp4", width: 1080, height: 1920, duration: 42, fps: 30 }];
    function pageBundle(options: Record<string, any> = { kind: "photo" }, media: any[] = files, account: Partial<TargetBundle["account"]> = {}): TargetBundle {
      return {
        target: { id: "pub_f", workspaceId: "ws_a", postId: "sp_1", platform: "facebook", status: "queued", attempts: 0, options, socialAccountId: "sa_f" },
        post: { id: "sp_1", workspaceId: "ws_a", caption: "Halo", media: { files: media } },
        account: { id: "sa_f", workspaceId: "ws_a", platform: "facebook", username: "Mokultur", status: "active", updatedAt: NOW, connection: "meta_token",
          secretData: encryptSecret({ method: "meta_token", pageAccessToken: "EAAsecret", pageId: "P", igUserId: "178", graphVersion: "v26.0" }, env), ...account },
      };
    }
    const live: MetaPublishResult = { outcome: "published", result: { id: "V1", url: "https://www.facebook.com/reel/V1/" } };

    test("goes to the Page: never the social service, Instagram's API or Instagram's quota", async () => {
      const { log, deps } = metaHarness(pageBundle(), live, { quota: { used: 100, limit: 100 } });
      expect(await publishTarget({ publicationId: "pub_f", workspaceId: "ws_a" }, deps)).toBe("published");
      expect([log.service.length, log.meta.length, log.quota]).toEqual([0, 0, 0]);
      expect(log.page[0].secret).toMatchObject({ pageId: "P" });
      // Facebook shows 3:4 as it is: no strips at the sides.
      expect(log.prepared[0].o).toMatchObject({ padTo45: false });
      expect(log.targets.at(-1)).toMatchObject({ status: "published", postUrl: "https://www.facebook.com/reel/V1/", externalPostId: "V1" });
      expect(log.cleaned).toBe(1);
    });

    test("a Reels carries its length and size (Reels or normal video), then its own Story", async () => {
      const { log, deps } = metaHarness(pageBundle({ kind: "reels", shareToStory: true }, reel), live);
      await publishTarget({ publicationId: "pub_f" }, deps);
      expect(log.page[0].input).toEqual({ kind: "reels", caption: "Halo", media: [{ path: "/data/content/c/r.mp4", type: "video", duration: 42, width: 1080, height: 1920, fps: 30 }] });
      expect(log.stories).toEqual([{ id: "V1", mode: "same" }]);
    });

    test("the Page is sent the files: no public link is needed, and copies are tidied whatever happens", async () => {
      for (const reply of [live, new Error("boom")]) {
        const { log, deps } = metaHarness(pageBundle(), reply, { link: () => { throw new MediaLinkConfigError("PUBLIC_APP_URL"); } });
        let tidied = 0;
        deps.repo.localFiles = async (keys) => ({ paths: keys.map((key) => `/data/${key}`), cleanup: async () => { tidied++; } });
        await publishTarget({ publicationId: "pub_f" }, deps);
        expect(log.page[0].input.media).toEqual([{ path: "/data/social/ws_a/meta_pub_1_0.jpg", type: "image" }]);
        expect([tidied, log.cleaned]).toEqual([1, 1]);
      }
    });

    test("a stored file that is gone fails plainly, with nothing sent", async () => {
      const { log, deps } = metaHarness(pageBundle({ kind: "reels" }, reel), live);
      deps.repo.localFiles = async () => { throw new Error("ENOENT /var/lib/x"); };
      await publishTarget({ publicationId: "pub_f" }, deps);
      expect(log.page).toEqual([]);
      expect(log.targets.at(-1)).toMatchObject({ status: "failed", error: "File media post ini tidak ditemukan di server; belum ada yang dikirim." });
    });

    test("its Story sends its own file without a caption, and queues no further Story", async () => {
      const { log, deps } = metaHarness(pageBundle({ kind: "story", storyOf: "pub_f0", storyFile: "content/c/r.mp4", storyMediaType: "video" }, reel), live);
      await publishTarget({ publicationId: "pub_f" }, deps);
      expect(log.page[0].input).toMatchObject({ kind: "story", caption: "" });
      expect(log.stories).toEqual([]);
    });

    test("an ended token holds the post on the Facebook account only", async () => {
      const { log, deps } = metaHarness(pageBundle(), { outcome: "account", accountStatus: "needs_login", message: "Token berakhir" });
      expect(await publishTarget({ publicationId: "pub_f" }, deps)).toBe("needs_action");
      expect(log.targets.at(-1)).toMatchObject({ status: "needs_action", responseMetadata: { held: "account" } });
      expect(log.accounts).toContainEqual({ status: "needs_login", statusMessage: "Token berakhir" });
    });

    test("an account that is not a token account is held, never sent another way", async () => {
      const { log, deps } = metaHarness(pageBundle({ kind: "photo" }, files, { connection: null, secretData: encryptSecret({ platform: "tiktok", account: {} }, env) }), live);
      expect(await publishTarget({ publicationId: "pub_f" }, deps)).toBe("wait:account");
      expect([log.service.length, log.page.length]).toEqual([0, 0]);
    });

    test("a crash after sending names Facebook and waits for a person", async () => {
      const { log, deps } = metaHarness(pageBundle(), new Error("boom"));
      expect(await publishTarget({ publicationId: "pub_f" }, deps)).toBe("needs_action");
      expect(log.targets.at(-1).error).toContain("Facebook");
    });

    test("the Story card points to the Page", () => {
      expect(storyPlan({ kind: "photo", story: { content: "card" } }, files[0], "same", "Mokultur", "facebook")).toMatchObject({ source: "card", sticker: false, hint: "Lihat post lengkapnya di Halaman Mokultur" });
      expect(storyPlan({ kind: "photo", shareToStory: true }, files[0], "same", "Mokultur", "facebook").hint).toBe("Lihat post lengkapnya di Halaman Mokultur");
    });

    test("retries only what was surely not posted", () => {
      expect(decide("facebook", { outcome: "retry", message: "x" } as any, 1, NOW).target).toBe("queued");
      expect(decide("facebook", { outcome: "uncertain" } as any, 1).target).toBe("needs_action");
    });

    test("what Facebook accepts", () => {
      const jpg = { mimeType: "image/jpeg", bytes: 1_000_000, width: 1080, height: 1440 };
      const mp4 = { mimeType: "video/mp4", bytes: 20_000_000, width: 1080, height: 1920, duration: 45, fps: 30 };
      expect(validateSocialMedia("facebook", "photo", [jpg], "")).toEqual([]);
      expect(validateSocialMedia("facebook", "reels", [{ ...mp4, duration: 300 }], "")).toEqual([]);
      expect(validateSocialMedia("facebook", "carousel", [jpg, jpg], "")).toEqual([]);
      expect(validateSocialMedia("facebook", "carousel", [jpg, mp4], "")).toEqual(["Facebook: carousel berisi video belum bisa dikirim. Pakai foto semua."]);
      expect(validateSocialMedia("facebook", "story", [{ ...mp4, duration: 75 }], "")[0]).toContain("Facebook: durasi maksimal");
      expect(validateSocialMedia("facebook", "photo", [mp4], "")[0]).toContain("video tidak bisa dipakai");
      expect(validateSocialMedia("facebook", "photo", [], "")).toEqual(["Pilih media untuk diunggah."]);
    });
  });

  test("token account goes to Meta, not the social service", async () => {
    const { log, deps } = metaHarness(tokenBundle(), published);
    expect(await publishTarget({ publicationId: "pub_1", workspaceId: "ws_a" }, deps)).toBe("published");
    expect(log.service).toHaveLength(0);
    expect(log.meta[0].secret).toMatchObject({ method: "meta_token", igUserId: "178" });
    expect(log.meta[0].input).toMatchObject({ kind: "photo", caption: "Halo", media: [{ url: "https://x.example/api/social/media/T/meta_pub_1_0.jpg", type: "image" }] });
    expect(log.prepared[0].o).toEqual({ padTo45: true });
    expect(log.targets.at(-1)).toMatchObject({ status: "published", postUrl: "https://www.instagram.com/p/ABC/" });
    expect(log.cleaned).toBe(1);
  });

  test("carousel is not paused for token accounts", async () => {
    const two = [...files, { storageKey: "renders/x/slide-02.png", mimeType: "image/png" }];
    const { deps } = metaHarness(tokenBundle({ kind: "carousel" }, "meta_token", two), published);
    expect(await publishTarget({ publicationId: "pub_1" }, deps)).toBe("published");
    const session = metaHarness(tokenBundle({ kind: "carousel" }, null, two), published);
    expect(await publishTarget({ publicationId: "pub_1" }, session.deps)).toBe("fail:carousel-paused");
  });

  test("quota used up defers", async () => {
    const { log, deps } = metaHarness(tokenBundle(), published, { quota: { used: 100, limit: 100 }, oldest24h: new Date(NOW.getTime() - 23 * 3_600_000) });
    expect(await publishTarget({ publicationId: "pub_1" }, deps)).toBe("defer:quota");
    expect(log.meta).toHaveLength(0);
    expect(log.enqueued[0].at.getTime()).toBe(NOW.getTime() + 3_600_000);
    expect(log.targets.at(-1)).toMatchObject({ error: META_COPY.quota });
    expect(log.targets.some((t: any) => t.status === "processing")).toBe(false);
  });

  test("music and Facebook share are skipped with a note", async () => {
    const { log, deps } = metaHarness(tokenBundle({ kind: "photo", music: { audioAssetId: "1" }, shareToFacebook: true, collaborators: ["a"], coauthorUserIds: ["99"] }), published);
    expect(await publishTarget({ publicationId: "pub_1" }, deps)).toBe("published");
    expect(log.meta[0].input.collaborators).toEqual(["a"]);
    expect(log.targets.at(-1).responseMetadata.note).toBe(META_COPY.skipped);
  });

  test("Story after the post uses \"same\" mode", async () => {
    const reel = [{ storageKey: "content/c/r.mp4", mimeType: "video/mp4", duration: 30 }];
    const { log, deps } = metaHarness(tokenBundle({ kind: "reels", shareToStory: true }, "meta_token", reel), published);
    expect(await publishTarget({ publicationId: "pub_1" }, deps)).toBe("published");
    expect(log.stories).toEqual([{ id: "M1", mode: "same" }]);
    expect(log.meta[0].input.media).toEqual([{ url: "https://x.example/api/social/media/T/r.mp4", type: "video" }]);
  });

  test("a story target sends its own file, unpadded, without caption or collaborators", async () => {
    const { log, deps } = metaHarness(tokenBundle({ kind: "story", storyOf: "pub_0", storyFile: "content/c/r.mp4", storyMediaType: "video" }), published);
    expect(await publishTarget({ publicationId: "pub_1" }, deps)).toBe("published");
    expect(log.prepared[0]).toEqual({ list: [{ storageKey: "content/c/r.mp4", mimeType: "video/mp4" }], o: { padTo45: false } });
    expect(log.meta[0].input).toMatchObject({ kind: "story", caption: "", collaborators: [] });
    expect(log.stories).toHaveLength(0);
  });

  test("story refused as non-Business marks the account", async () => {
    const { log, deps } = metaHarness(tokenBundle({ kind: "story", storyFile: "social/ws_a/story_pub_0.png", storyMediaType: "image" }), { outcome: "failed", storyUnsupported: true, message: META_COPY.storyBusiness });
    expect(await publishTarget({ publicationId: "pub_1" }, deps)).toBe("failed");
    expect(log.storyUnsupported).toEqual(["sa_1"]);
    expect(log.targets.at(-1)).toMatchObject({ status: "failed", error: META_COPY.storyBusiness });
  });

  test("no public https base fails before Meta", async () => {
    const { log, deps } = metaHarness(tokenBundle(), published, { link: () => { throw new MediaLinkConfigError("PUBLIC_APP_URL harus diisi alamat https:// aplikasi ini."); } });
    expect(await publishTarget({ publicationId: "pub_1" }, deps)).toBe("failed");
    expect(log.meta).toHaveLength(0);
    expect(log.targets.at(-1)).toMatchObject({ status: "failed", error: "PUBLIC_APP_URL harus diisi alamat https:// aplikasi ini." });
    expect(log.cleaned).toBe(1);
  });

  test("expired token holds the post", async () => {
    const { log, deps } = metaHarness(tokenBundle(), { outcome: "account", accountStatus: "needs_login", message: META_COPY.tokenEnded, graphError: { error: { code: 190, access_token: "***" } } });
    expect(await publishTarget({ publicationId: "pub_1" }, deps)).toBe("needs_action");
    expect(log.accounts.find((a: any) => a.status)).toMatchObject({ status: "needs_login", statusMessage: META_COPY.tokenEnded });
    expect(log.targets.at(-1).responseMetadata).toMatchObject({ held: "account", graph: { error: { code: 190 } } });
  });

  test("secret never reaches stored metadata", async () => {
    for (const reply of [published, { outcome: "failed", message: "x", graphError: { error: { message: "***" } } } as MetaPublishResult, new Error("boom")]) {
      const { log, deps } = metaHarness(tokenBundle(), reply);
      await publishTarget({ publicationId: "pub_1" }, deps);
      expect(JSON.stringify(log.targets)).not.toContain("EAAsecret");
      expect(JSON.stringify(log.accounts.filter((a: any) => !a.secretData))).not.toContain("EAAsecret");
    }
  });

  test("prepared copies are cleaned up even when Meta throws", async () => {
    const { log, deps } = metaHarness(tokenBundle(), new Error("boom"));
    expect(await publishTarget({ publicationId: "pub_1" }, deps)).toBe("needs_action");
    expect(log.cleaned).toBe(1);
  });
});

describe("Story after the post: same video or the card", () => {
  const clip = (duration: number, bytes = 20_000_000) => ({ storageKey: "content/c/r.mp4", mimeType: "video/mp4", duration, bytes });
  test("a Reels or feed video of 3–60 s and at most 100 MB goes to Story as it is", () => {
    expect(storyShareSource("reels", clip(30), "same")).toBe("same-video");
    expect(storyShareSource("video", clip(60), "same")).toBe("same-video");
  });
  test("everything else gets the card", () => {
    expect(storyShareSource("carousel", clip(30), "same")).toBe("card");
    expect(storyShareSource("reels", clip(61), "same")).toBe("card");
    expect(storyShareSource("reels", clip(2), "same")).toBe("card");
    expect(storyShareSource("reels", clip(30, 150_000_000), "same")).toBe("card");
    expect(storyShareSource("photo", { storageKey: "renders/a.png", mimeType: "image/png" }, "same")).toBe("card");
    expect(storyShareSource("reels", clip(30), "sticker")).toBe("card");
  });
});

describe("storyPlan: the Story follows the post's Story settings", () => {
  const reel = (duration: number) => ({ storageKey: "content/c/r.mp4", mimeType: "video/mp4", duration, bytes: 20_000_000 });
  const photo = { storageKey: "renders/a.png", mimeType: "image/png" };
  test("posts made before Story settings keep today's Story", () => {
    expect(storyPlan({ kind: "reels", shareToStory: true }, reel(30), "same", "mokultur")).toMatchObject({ source: "same-video", sticker: false });
    expect(storyPlan({ kind: "photo", shareToStory: true }, photo, "sticker", "mokultur")).toEqual({
      source: "card", sticker: true, label: "POST BARU", hint: "Ketuk untuk lihat post", background: { kind: "blur" }, showLogo: true,
    });
  });
  test("a token account's card with its own look", () => {
    const story = { content: "card", label: "Rilis", hint: null, background: { kind: "brand" }, showLogo: false };
    expect(storyPlan({ kind: "reels", shareToStory: true, story }, reel(30), "same", "mokultur")).toEqual({
      source: "card", sticker: false, label: "Rilis", hint: "Lihat post lengkapnya di profil @mokultur", background: { kind: "brand" }, showLogo: false,
    });
  });
  test("same video asked, but the video is too long: the card", () => {
    expect(storyPlan({ kind: "reels", story: { content: "video" } }, reel(108), "same", "mokultur")).toMatchObject({ source: "card", sticker: false });
  });
  test("a session account's plain card has no sticker and points to the profile", () => {
    expect(storyPlan({ kind: "photo", story: { content: "card", hint: "" } }, photo, "sticker", "ngobrolinkultur")).toMatchObject({ source: "card", sticker: false, hint: "Lihat post lengkapnya di profil @ngobrolinkultur" });
  });
  test("a token account never gets the sticker", () => {
    expect(storyPlan({ kind: "photo", story: { content: "sticker" } }, photo, "same", "mokultur")).toMatchObject({ source: "card", sticker: false });
  });
  test("an own line is kept", () => {
    expect(storyPlan({ kind: "photo", story: { content: "sticker", hint: "Cek sekarang" } }, photo, "sticker", "x")).toMatchObject({ sticker: true, hint: "Cek sekarang" });
  });
});
