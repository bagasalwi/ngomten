import { db, schema } from "@ngomten/database";
import { and, count, eq, gte, inArray, lt, min } from "drizzle-orm";
import { getStorageProvider, localCopy } from "@ngomten/storage";
import { contentEngine } from "@ngomten/content-engine";
import { JobType } from "@ngomten/shared";
import { INSTAGRAM_CAROUSEL_PAUSED, INSTAGRAM_CAROUSELS_PAUSED } from "@ngomten/shared/src/social-limits";
import { renderShareStory } from "@ngomten/image-renderer";
import { runRenderProcess } from "../../video-renderer/src/process";
import { rm } from "node:fs/promises";
import {
  decide, decryptSecret, encryptSecret, isMetaSecret, jsonObject, mediaLinkUrl, metaQuota, publishToFacebook, publishWithMeta, socialService, SocialServiceError, throttleConfig, throttleWait,
  type MetaPublishResult, type MetaSecret, type ServicePublishResult, type SocialPlatform, type TargetStatus,
} from "@ngomten/publishing";
import { notifySocialEvent, type SocialPushEvent } from "./push-events";
import { prepareMetaJpeg } from "./meta-media";
import { metaQuotaDefer, metaTokenEnded, metaUnclear, publishViaMeta, storyPlan } from "./social-meta";

/**
 * Publishing one target (a publication) of a social post, in the worker's social lane.
 *
 * Never throws for an expected outcome: the generic job retry would publish twice. Retries are
 * decided here (decide() in @ngomten/publishing): TikTok only when autotok says retryable,
 * Instagram never once an upload started. Each target is independent of the post's other targets.
 * An Instagram account connected with a Meta token (metadata.connection "meta_token") and its
 * Facebook Page publish through Meta's official API instead of the social service (social-meta.ts).
 */
export interface TargetBundle {
  target: { id: string; workspaceId: string | null; postId: string | null; platform: string; status: string; attempts: number; options: Record<string, any> | null; socialAccountId: string; scheduledAt?: Date | null };
  post: { id: string; workspaceId: string; caption: string; media: Record<string, any> };
  account: { id: string; workspaceId: string; platform: string; username: string | null; status: string; secretData: string | null; updatedAt: Date; connection: string | null };
}

export interface SocialRepo {
  load(publicationId: string): Promise<TargetBundle | null>;
  updateTarget(id: string, values: Partial<{ status: TargetStatus; attempts: number; error: string | null; postUrl: string | null; externalPostId: string | null; publishedAt: Date | null; responseMetadata: Record<string, any> }>): Promise<void>;
  updateAccount(id: string, values: Partial<{ status: string; statusMessage: string | null; secretData: string; lastUsedAt: Date; lastPublishedAt: Date }>): Promise<void>;
  /** Published targets of this account since `since`, and the oldest one. */
  recentPublishes(accountId: string, since: Date): Promise<{ count: number; oldest: Date | null; last: Date | null }>;
  enqueue(platform: SocialPlatform, publicationId: string, workspaceId: string, at: Date): Promise<void>;
  /** After every target of the post is done: the post's status, and uploaded files removed. */
  settlePost(postId: string): Promise<void>;
  /** The stored files as paths on this server for the publishing service (downloaded from a bucket), and their cleanup. */
  localFiles(storageKeys: string[]): Promise<{ paths: string[]; cleanup: () => Promise<void> }>;
  /**
   * After an Instagram or Facebook feed post is out, its Story, queued on the same account. "sticker" (session accounts): a "Post baru"
   * card with the tappable post sticker. "same" (token accounts): the same video when it is 60 s or
   * shorter, else the card without a sticker (the API has none).
   */
  queueStoryShare?(bundle: TargetBundle, mediaId: string, mode: "sticker" | "same"): Promise<void>;
  /** JPEG copies Meta can download (3:4 widened to 4:5 when padTo45); videos pass through. cleanup removes the copies. */
  prepareMetaImages?(target: TargetBundle["target"], files: Array<{ storageKey: string; mimeType?: string }>, opts: { padTo45: boolean; max?: { width: number; height: number } }): Promise<{ files: Array<{ storageKey: string; type: "image" | "video" }>; cleanup: () => Promise<void> }>;
  /** Meta refused a Story because the account is not a Business account: the form stops offering Story. */
  markStoryUnsupported?(accountId: string): Promise<void>;
}

export interface SocialDeps {
  repo: SocialRepo; service: ReturnType<typeof socialService>; now: () => Date; env: Record<string, string | undefined>;
  /** Outcomes for push notifications (push-events.ts); it can never hold up or break a publish. */
  events?: (event: SocialPushEvent) => void;
  /** Meta's API for token accounts (publishPage: their Facebook Page); links are signed /api/social/media URLs. */
  meta?: { publish: typeof publishWithMeta; publishPage: typeof publishToFacebook; quota: typeof metaQuota; link: (storageKey: string) => string };
}

const RESTRICTED_PAUSE_MS = 60 * 60_000;
const PUBLISH_TIMEOUT_MS = 20 * 60_000;

export async function publishTarget(payload: { publicationId?: string; workspaceId?: string }, deps: SocialDeps): Promise<string> {
  const { repo } = deps;
  if (!payload.publicationId) return "skip:no-id";
  const bundle = await repo.load(payload.publicationId);
  if (!bundle) return "skip:missing";
  const { target, post, account } = bundle;
  const emit = (event: SocialPushEvent) => { try { deps.events?.(event); } catch { /* notifications never break a publish */ } };
  const outcome = (kind: "published" | "failed", message?: string, needsCheck = false) => emit({
    kind, publicationId: target.id, postId: post.id, workspaceId: post.workspaceId, platform: target.platform, username: account.username, options: target.options, message, needsCheck,
  });
  // Only queued targets run (cancelled, done, or already running ones are left alone).
  if (target.status !== "queued") return `skip:${target.status}`;
  // Rescheduled later: this job was queued for the old time; the new job runs at the new time.
  if (target.scheduledAt && target.scheduledAt.getTime() > deps.now().getTime() + 30_000) return "skip:rescheduled";
  // The same workspace end to end, checked again here before any secret is decrypted.
  if (!target.workspaceId || target.workspaceId !== post.workspaceId || post.workspaceId !== account.workspaceId || (payload.workspaceId && payload.workspaceId !== target.workspaceId) || account.platform !== target.platform) {
    await repo.updateTarget(target.id, { status: "failed", error: "Akun tujuan tidak cocok dengan workspace post ini." });
    return "fail:workspace";
  }
  const platform = target.platform as SocialPlatform;
  // A Facebook Page is only ever a token account: without a readable token it is held, never sent another way.
  const viaMeta = platform === "facebook" || (platform === "instagram" && account.connection === "meta_token");
  // Instagram carousels are paused (INSTAGRAM_CAROUSEL_PAUSED) for session accounts: sending one ends
  // the session. Meta's API has no such problem.
  if (INSTAGRAM_CAROUSELS_PAUSED && platform === "instagram" && !viaMeta && target.options?.kind === "carousel") {
    await repo.updateTarget(target.id, { status: "failed", error: INSTAGRAM_CAROUSEL_PAUSED });
    await repo.settlePost(post.id);
    outcome("failed", INSTAGRAM_CAROUSEL_PAUSED);
    return "fail:carousel-paused";
  }
  if (!account.secretData || account.status === "needs_login" || account.status === "disconnected") {
    // Held for the account (nothing was sent): retried together once the account is back.
    await repo.updateTarget(target.id, { status: "needs_action", error: "Akun perlu dihubungkan ulang di halaman Akun publikasi, lalu coba lagi.", responseMetadata: { held: "account" } });
    await repo.settlePost(post.id);
    return "wait:account";
  }
  const now = deps.now();
  // A restricted account rests an hour before the next try.
  if (account.status === "restricted" && now.getTime() - account.updatedAt.getTime() < RESTRICTED_PAUSE_MS) {
    const at = new Date(account.updatedAt.getTime() + RESTRICTED_PAUSE_MS);
    await repo.updateTarget(target.id, { error: "Akun sedang dibatasi platform; dicoba lagi otomatis." });
    await repo.enqueue(platform, target.id, target.workspaceId, at);
    return "defer:restricted";
  }
  // Throttle per account: a gap between publishes and a cap per hour.
  const config = throttleConfig(deps.env);
  const recent = await repo.recentPublishes(account.id, new Date(now.getTime() - 3_600_000));
  const wait = throttleWait({ now, lastPublishedAt: recent.last, recentCount: recent.count, oldestRecentAt: recent.oldest, ...config });
  if (wait > 0) {
    await repo.updateTarget(target.id, { error: `Menunggu jeda antar-post akun ini (±${Math.ceil(wait / 60_000)} menit).` });
    await repo.enqueue(platform, target.id, target.workspaceId, new Date(now.getTime() + wait + 1000));
    return "defer:throttle";
  }
  let metaSecret: MetaSecret | null = null;
  if (viaMeta) {
    try {
      const secret = decryptSecret<unknown>(account.secretData, deps.env);
      if (isMetaSecret(secret)) metaSecret = secret;
    } catch { /* unreadable: held below */ }
    if (!metaSecret) {
      await repo.updateTarget(target.id, { status: "needs_action", error: "Token Meta akun ini tidak terbaca. Hubungkan ulang di halaman Akun publikasi, lalu coba lagi.", responseMetadata: { held: "account" } });
      await repo.updateAccount(account.id, { status: "needs_login", statusMessage: metaTokenEnded(platform) });
      await repo.settlePost(post.id);
      return "wait:account";
    }
    // Instagram's 24-hour API limit: wait until the oldest post leaves the window.
    const deferred = platform === "instagram" ? await metaQuotaDefer(bundle, metaSecret, deps) : null;
    if (deferred) {
      await repo.updateTarget(target.id, { error: deferred.message });
      await repo.enqueue(platform, target.id, target.workspaceId, deferred.deferUntil);
      return "defer:quota";
    }
  }

  const attempt = target.attempts + 1;
  await repo.updateTarget(target.id, { status: "processing", attempts: attempt, error: null });
  let result: MetaPublishResult;
  let note: string | undefined;
  try {
    if (metaSecret) {
      ({ result, note } = await publishViaMeta(bundle, metaSecret, deps));
    } else {
      const secret = decryptSecret<any>(account.secretData, deps.env);
      const options = target.options || {};
      // A shared-post story carries its own picture (rendered when the feed post went out).
      const keys: string[] = options.kind === "story" && typeof options.storyFile === "string"
        ? [options.storyFile]
        : (post.media?.files || []).map((file: { storageKey: string }) => file.storageKey);
      const local = await repo.localFiles(keys);
      const files = local.paths;
      try {
      result = platform === "instagram"
        ? await deps.service.post<ServicePublishResult>("/ig/publish", {
          settings: secret.settings, username: account.username || "", password: secret.password || null, proxy: secret.proxy || null,
          kind: options.kind || "photo", files, caption: options.kind === "story" ? "" : post.caption, options,
        }, PUBLISH_TIMEOUT_MS)
        : await deps.service.post<ServicePublishResult>("/tt/publish", {
          account: secret.account, username: account.username || "", proxy: secret.proxy || null,
          file: files[0], caption: typeof options.caption === "string" && options.caption.trim() ? options.caption : post.caption, options,
        }, PUBLISH_TIMEOUT_MS);
      } finally {
        await local.cleanup();
      }
      if (result.settings && platform === "instagram") {
        await repo.updateAccount(account.id, { secretData: encryptSecret({ ...secret, settings: result.settings }, deps.env) });
      }
      if ((result as any).account && platform === "tiktok") {
        await repo.updateAccount(account.id, { secretData: encryptSecret({ ...secret, account: (result as any).account }, deps.env) });
      }
    }
  } catch (error) {
    // The service could not be reached: nothing was sent, try again. A timeout while it worked
    // may have posted: a person checks.
    const unreachable = error instanceof SocialServiceError && /tidak bisa dihubungi|belum dikonfigurasi/.test(error.message);
    // The service refused the request (4xx): nothing was uploaded, so this is a plain failure.
    const refused = error instanceof SocialServiceError && error.status >= 400 && error.status < 500;
    result = metaSecret
      ? { outcome: "uncertain", message: metaUnclear(platform) }
      : unreachable
      ? { outcome: "retry", message: "Layanan publikasi sedang tidak tersedia; dicoba lagi otomatis." }
      : refused
        ? { outcome: "failed", message: "Layanan publikasi menolak data post ini; belum ada yang diunggah. Coba lagi, atau hubungi App Admin bila terulang." }
        : { outcome: "uncertain", message: "Layanan publikasi tidak menjawab tepat waktu. Post mungkin sudah tayang: cek profil sebelum mencoba lagi." };
  }

  const decision = decide(platform, result, attempt, deps.now());
  await repo.updateAccount(account.id, { lastUsedAt: deps.now() });
  if (decision.account) await repo.updateAccount(account.id, { status: decision.account, statusMessage: decision.message || null });
  if (result.storyUnsupported && repo.markStoryUnsupported) await repo.markStoryUnsupported(account.id).catch(() => {});
  // Meta's own error (token already masked), kept on targets that did not go out.
  const graph = result.graphError !== undefined ? { graph: result.graphError } : {};
  note ??= (result.result as any)?.note;
  // "Akun perlu login ulang": once, when a working account's session ends (held targets stop earlier).
  if (decision.account === "needs_login" && account.status !== "needs_login") {
    emit({ kind: "account_needs_login", account: { id: account.id, workspaceId: account.workspaceId, platform: account.platform, username: account.username } });
  }
  if (decision.target === "published") {
    await repo.updateTarget(target.id, {
      status: "published", error: null, publishedAt: deps.now(), postUrl: result.result?.url || null, externalPostId: result.result?.id || null,
      responseMetadata: { code: result.result?.code || null, ...(note ? { note } : {}) },
    });
    await repo.updateAccount(account.id, { lastPublishedAt: deps.now(), ...(account.status !== "active" ? { status: "active", statusMessage: null } : {}) });
    // "Bagikan juga ke Story": never holds up the feed post's own result.
    if (platform !== "tiktok" && target.options?.shareToStory === true && target.options?.kind !== "story" && result.result?.id && repo.queueStoryShare) {
      await repo.queueStoryShare(bundle, String(result.result.id), viaMeta ? "same" : "sticker").catch((error) => console.warn(`[Social] Story for ${target.id} not queued:`, error instanceof Error ? error.message : error));
    }
  } else if (decision.retryAt) {
    await repo.updateTarget(target.id, { status: "queued", error: decision.message || null, ...(result.graphError !== undefined ? { responseMetadata: graph } : {}) });
    await repo.enqueue(platform, target.id, target.workspaceId, decision.retryAt);
  } else {
    // An account problem (session ended, restricted) is raised before anything is posted.
    const metadata = { ...(decision.account ? { held: "account" } : {}), ...graph };
    await repo.updateTarget(target.id, { status: decision.target, error: decision.message || "Gagal dipublikasikan.", ...(Object.keys(metadata).length ? { responseMetadata: metadata } : {}) });
  }
  await repo.settlePost(post.id);
  if (decision.target === "published") outcome("published");
  else if (!decision.retryAt) outcome("failed", decision.message || "Gagal dipublikasikan.", decision.target === "needs_action" && !decision.account);
  return `${decision.target}${decision.retryAt ? ":retry" : ""}`;
}

// --- database implementation -------------------------------------------------------------------
export const JOB_FOR: Record<SocialPlatform, string> = { instagram: JobType.PUBLICATION_INSTAGRAM, facebook: JobType.PUBLICATION_FACEBOOK, tiktok: JobType.PUBLICATION_TIKTOK };
const TERMINAL: TargetStatus[] = ["published", "failed", "needs_action", "cancelled"];

export const databaseSocialRepo: SocialRepo = {
  async load(publicationId) {
    const [target] = await db.select().from(schema.publications).where(eq(schema.publications.id, publicationId)).limit(1);
    // A manual mark (posted by hand) has no account and is never sent.
    if (!target?.postId || !target.socialAccountId) return null;
    const [post] = await db.select().from(schema.socialPosts).where(eq(schema.socialPosts.id, target.postId)).limit(1);
    const [account] = await db.select().from(schema.socialAccounts).where(eq(schema.socialAccounts.id, target.socialAccountId)).limit(1);
    if (!post || !account) return null;
    return {
      target: { id: target.id, workspaceId: target.workspaceId, postId: target.postId, platform: target.platform, status: target.status, attempts: target.attempts, options: jsonObject(target.options), socialAccountId: target.socialAccountId, scheduledAt: target.scheduledAt },
      post: { id: post.id, workspaceId: post.workspaceId, caption: post.caption, media: jsonObject(post.media) },
      account: { id: account.id, workspaceId: account.workspaceId, platform: account.platform, username: account.username, status: account.status, secretData: account.secretData, updatedAt: account.updatedAt, connection: (jsonObject(account.metadata).connection as string | undefined) ?? null },
    };
  },
  async updateTarget(id, values) {
    await db.update(schema.publications).set({ ...values, updatedAt: new Date() }).where(eq(schema.publications.id, id));
  },
  async updateAccount(id, values) {
    await db.update(schema.socialAccounts).set({ ...values, ...(values.status ? { updatedAt: new Date() } : {}) }).where(eq(schema.socialAccounts.id, id));
  },
  async recentPublishes(accountId, since) {
    const [row] = await db.select({ total: count(), oldest: min(schema.publications.publishedAt) }).from(schema.publications)
      .where(and(eq(schema.publications.socialAccountId, accountId), eq(schema.publications.status, "published"), gte(schema.publications.publishedAt, since)));
    const [account] = await db.select({ last: schema.socialAccounts.lastPublishedAt }).from(schema.socialAccounts).where(eq(schema.socialAccounts.id, accountId)).limit(1);
    return { count: Number(row?.total ?? 0), oldest: row?.oldest ? new Date(row.oldest) : null, last: account?.last ?? null };
  },
  async enqueue(platform, publicationId, workspaceId, at) {
    await contentEngine.enqueueJob(JOB_FOR[platform], { publicationId, workspaceId }, at);
  },
  async settlePost(postId) {
    const targets = await db.select({ status: schema.publications.status }).from(schema.publications).where(eq(schema.publications.postId, postId));
    if (!targets.length || targets.some((t) => !TERMINAL.includes(t.status as TargetStatus))) return;
    const statuses = targets.map((t) => t.status);
    const status = statuses.every((s) => s === "published" || s === "cancelled") ? (statuses.includes("published") ? "published" : "cancelled")
      : statuses.some((s) => s === "published") ? "partial" : "failed";
    await db.update(schema.socialPosts).set({ status, updatedAt: new Date() }).where(eq(schema.socialPosts.id, postId));
    // Uploaded media is temporary: removed once nothing can retry it any more.
    if (status === "published" || status === "cancelled") {
      const [post] = await db.select({ media: schema.socialPosts.media, workspaceId: schema.socialPosts.workspaceId }).from(schema.socialPosts).where(eq(schema.socialPosts.id, postId)).limit(1);
      const media = (post?.media as any) || {};
      if (media.uploaded) {
        const storage = getStorageProvider();
        for (const file of media.files || []) {
          if (typeof file.storageKey === "string" && file.storageKey.startsWith(`social/${post!.workspaceId}/`)) await storage.delete(file.storageKey).catch(() => {});
        }
      }
    }
  },
  async localFiles(storageKeys) {
    const storage = getStorageProvider();
    const copies: Array<{ path: string; cleanup: () => Promise<void> }> = [];
    try {
      for (const key of storageKeys) copies.push(await localCopy(storage, key));
    } catch (error) {
      await Promise.all(copies.map((copy) => copy.cleanup()));
      throw error;
    }
    return { paths: copies.map((copy) => copy.path), cleanup: async () => { await Promise.all(copies.map((copy) => copy.cleanup())); } };
  },
  async queueStoryShare({ target, post, account }, mediaId, mode) {
    const file = ((post.media?.files || []) as Array<{ storageKey: string; mimeType?: string; width?: number; height?: number; duration?: number | null; bytes?: number | null }>)[0];
    if (!file?.storageKey || !target.workspaceId) return;
    const isVideo = String(file.mimeType || "").startsWith("video/");
    // The post's Story settings (Buat post's Story step, or Ubah Story); older posts get the old Story.
    const plan = storyPlan(target.options, file, mode, account.username, account.platform);
    let options: Record<string, unknown>;
    if (plan.source === "same-video") {
      // Token accounts: a Reels/video of 3–60 s goes to Story as it is.
      options = { kind: "story", storyOf: target.id, storyFile: file.storageKey, storyMediaType: "video" };
    } else {
      const storage = getStorageProvider();
      let imageKey = file.storageKey;
      // Reels and videos: a frame at one second stands for the post (made beside a local copy, then stored).
      if (isVideo) {
        imageKey = `social/${target.workspaceId}/story_src_${target.id}.jpg`;
        const video = await localCopy(storage, file.storageKey);
        const out = `${video.path}.story.jpg`;
        try {
          await runRenderProcess("ffmpeg", ["-y", "-ss", "1", "-i", video.path, "-frames:v", "1", "-q:v", "2", out], { timeoutMs: 60_000 });
          await storage.putFile(imageKey, out, "image/jpeg");
        } finally {
          await video.cleanup();
          await rm(out, { force: true });
        }
      }
      const aspect = file.width && file.height ? file.width / file.height : 0.8;
      const { storageKey, sticker } = await renderShareStory({
        workspaceId: target.workspaceId, imageKey, aspect, outKey: `social/${target.workspaceId}/story_${target.id}.png`,
        hint: plan.hint, label: plan.label, background: plan.background, showLogo: plan.showLogo,
      });
      // The API has no post sticker: token accounts (and a plain card) get the card alone.
      options = plan.sticker
        ? { kind: "story", storyOf: target.id, shareMediaPk: mediaId, sticker, storyFile: storageKey }
        : { kind: "story", storyOf: target.id, storyFile: storageKey, storyMediaType: "image" };
    }
    const [row] = await db.select().from(schema.publications).where(eq(schema.publications.id, target.id)).limit(1);
    const id = `pub_${target.platform.slice(0, 2)}_${Date.now()}_${Math.random().toString(36).slice(2, 8)}`;
    const now = new Date();
    await db.insert(schema.publications).values({
      id, workspaceId: target.workspaceId, postId: post.id, contentId: row?.contentId ?? null, outputId: row?.outputId ?? null,
      socialAccountId: target.socialAccountId, platform: target.platform, status: "queued", attempts: 0,
      options, createdAt: now, updatedAt: now,
    } as any);
    await contentEngine.enqueueJob(JOB_FOR[target.platform as SocialPlatform], { publicationId: id, workspaceId: target.workspaceId }, now);
  },
  async prepareMetaImages(target, files, opts) {
    const storage = getStorageProvider();
    const made: string[] = [];
    const cleanup = async () => { await Promise.all(made.map((key) => storage.delete(key).catch(() => {}))); };
    const out: Array<{ storageKey: string; type: "image" | "video" }> = [];
    try {
      for (const [index, file] of files.entries()) {
        if (String(file.mimeType || "").startsWith("video/")) {
          out.push({ storageKey: file.storageKey, type: "video" });
          continue;
        }
        const key = `social/${target.workspaceId}/meta_${target.id}_${index}.jpg`;
        const local = await localCopy(storage, file.storageKey);
        const jpeg = `${local.path}.meta.jpg`;
        try {
          await prepareMetaJpeg(local.path, jpeg, opts);
          await storage.putFile(key, jpeg, "image/jpeg");
          made.push(key);
        } finally {
          await local.cleanup();
          await rm(jpeg, { force: true });
        }
        out.push({ storageKey: key, type: "image" });
      }
    } catch (error) {
      await cleanup();
      throw error;
    }
    return { files: out, cleanup };
  },
  async markStoryUnsupported(accountId) {
    const [row] = await db.select({ metadata: schema.socialAccounts.metadata }).from(schema.socialAccounts).where(eq(schema.socialAccounts.id, accountId)).limit(1);
    await db.update(schema.socialAccounts).set({ metadata: { ...jsonObject(row?.metadata), storyUnsupported: true } }).where(eq(schema.socialAccounts.id, accountId));
  },
};

export function createSocialDeps(): SocialDeps {
  return {
    repo: databaseSocialRepo, service: socialService(), now: () => new Date(), env: process.env, events: notifySocialEvent,
    meta: { publish: publishWithMeta, publishPage: publishToFacebook, quota: metaQuota, link: (key) => mediaLinkUrl(key, new Date()) },
  };
}

/**
 * Jobs left "running" when the worker stopped (run once at start, before any lane claims a job:
 * this process is the only worker, so every running job belongs to a previous process). Others go
 * back to the queue; a publish that was running may have posted, so its target waits for a person
 * instead (never published twice).
 */
export async function recoverInterruptedJobs(startedBefore = new Date()) {
  const stale = await db.select().from(schema.jobs).where(and(eq(schema.jobs.status, "running"), lt(schema.jobs.lockedAt, startedBefore))).limit(500);
  for (const job of stale) {
    const publicationId = (job.payload as any)?.publicationId;
    if (Object.values(JOB_FOR).includes(job.type) && typeof publicationId === "string") {
      await db.update(schema.publications).set({ status: "needs_action", error: "Proses unggah terhenti di tengah jalan. Cek profil sebelum mencoba lagi.", updatedAt: new Date() })
        .where(and(eq(schema.publications.id, publicationId), inArray(schema.publications.status, ["processing"])));
      await db.update(schema.jobs).set({ status: "failed", error: "Stale publish job (worker stopped)" }).where(eq(schema.jobs.id, job.id));
    } else {
      await db.update(schema.jobs).set({ status: "pending", lockedAt: null, scheduledAt: new Date() }).where(eq(schema.jobs.id, job.id));
    }
  }
  return stale.length;
}

/**
 * Uploaded post media older than `maxAgeDays` that no waiting or running target needs: files
 * uploaded but never posted, and those of posts that ended without being published (failed ones
 * can no longer be retried after this). Published/cancelled posts already removed theirs.
 */
export async function cleanupSocialUploads(maxAgeDays = 7, now = Date.now()) {
  const storage = getStorageProvider();
  const files = await storage.list("social/").catch(() => []);
  if (!files.length) return 0;
  const active = await db.select({ media: schema.socialPosts.media }).from(schema.socialPosts)
    .innerJoin(schema.publications, eq(schema.publications.postId, schema.socialPosts.id))
    .where(inArray(schema.publications.status, ["queued", "processing"]));
  const needed = new Set(active.flatMap((row) => ((row.media as any)?.files || []).map((file: any) => String(file.storageKey))));
  let removed = 0;
  for (const file of files) {
    // Only social/<workspace>/<file>: the uploads, never anything deeper.
    if (file.storageKey.split("/").length !== 3 || needed.has(file.storageKey)) continue;
    if (file.modifiedAt === undefined || now - file.modifiedAt < maxAgeDays * 86_400_000) continue;
    await storage.delete(file.storageKey).catch(() => {});
    removed++;
  }
  return removed;
}
