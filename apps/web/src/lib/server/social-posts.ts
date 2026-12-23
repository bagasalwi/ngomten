import { db, schema } from "@ngomten/database";
import { and, desc, eq, inArray } from "drizzle-orm";
import { getStorageProvider, localCopy } from "@ngomten/storage";
import { probeFile } from "./media-probe";
import { contentEngine } from "@ngomten/content-engine";
import { JobType } from "@ngomten/shared";
import { validateSocialMedia, type MediaFacts, type SocialKind } from "@ngomten/shared/src/social-limits";
import { SOCIAL_PLATFORM_NAME, type SocialPlatform, type TargetStatus } from "@ngomten/publishing/src/rules";
import { outputDownload } from "./render-downloads";
import { encryptSecret, jsonObject, META_COPY, socialService } from "@ngomten/publishing";
import { SOCIAL_LIMITS } from "@ngomten/shared/src/social-limits";
import { storyTargetOptions } from "@ngomten/shared/src/story-settings";
import { connectionOf, readSecret, saveFacebookPages, type InstagramSecret } from "./social-accounts";
import { RESEND_PLATFORMS, resendRefusal } from "./resend-rules";
import { outputInWorkspace } from "./workspace";

/**
 * Social posts: what a member asked to publish, and one publication (target) per platform account.
 * The media is checked here, on the server, before anything is queued.
 */
export const JOB_FOR: Record<SocialPlatform, string> = { instagram: JobType.PUBLICATION_INSTAGRAM, facebook: JobType.PUBLICATION_FACEBOOK, tiktok: JobType.PUBLICATION_TIKTOK };

/** A target's stored options, built here field by field: nothing else a client sends is kept. */
export const targetOptions = {
  /** Facebook: the shared kind and its own Story after the post (a Page is always a token account). */
  facebook: (input: Record<string, unknown>, kind: SocialKind, files: MediaFacts[]) => ({ kind, ...storyTargetOptions(input, { kind, connection: "meta_token", file: files[0] as StoredMedia | undefined }) }),
};

export const newTargetId = (platform: SocialPlatform) => `pub_${platform.slice(0, 2)}_${Date.now()}_${Math.random().toString(36).slice(2, 8)}`;

/** The chosen Instagram track, checked (ids are Instagram's numbers); null when none. */
export function readMusic(input: unknown): Record<string, unknown> | null {
  if (!input || typeof input !== "object") return null;
  const value = input as Record<string, unknown>;
  const digits = (key: string) => (typeof value[key] === "string" || typeof value[key] === "number") && /^\d{1,30}$/.test(String(value[key])) ? String(value[key]) : "";
  const audioAssetId = digits("audioAssetId"), audioClusterId = digits("audioClusterId");
  if (!audioAssetId || !audioClusterId) throw new PostInputError("Musik yang dipilih tidak valid. Cari dan pilih lagi.");
  const text = (key: string) => (typeof value[key] === "string" ? (value[key] as string).replace(/\s+/g, " ").trim().slice(0, 200) : "");
  const ms = (key: string) => Math.max(0, Math.min(30 * 60_000, Math.round(Number(value[key]) || 0)));
  return {
    audioAssetId, audioClusterId, title: text("title"), artist: text("artist"),
    ...(digits("musicCanonicalId") ? { musicCanonicalId: digits("musicCanonicalId") } : {}),
    durationMs: ms("durationMs"), startMs: ms("startMs"),
  };
}

export class PostInputError extends Error {
  constructor(message: string, readonly problems: string[] = []) { super(message); }
}

/** What a file is, from its first bytes (never from the name or the browser's type). */
export function sniffMime(head: Uint8Array): string | null {
  const b = Buffer.from(head);
  if (b.length >= 3 && b[0] === 0xff && b[1] === 0xd8 && b[2] === 0xff) return "image/jpeg";
  if (b.length >= 8 && b.subarray(0, 8).equals(Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]))) return "image/png";
  if (b.length >= 12 && b.toString("ascii", 0, 4) === "RIFF" && b.toString("ascii", 8, 12) === "WEBP") return "image/webp";
  if (b.length >= 12 && b.toString("ascii", 4, 8) === "ftyp") return b.toString("ascii", 8, 10) === "qt" ? "video/quicktime" : "video/mp4";
  if (b.length >= 4 && b[0] === 0x1a && b[1] === 0x45 && b[2] === 0xdf && b[3] === 0xa3) return "video/webm";
  return null;
}

export const EXTENSION: Record<string, string> = { "image/jpeg": "jpg", "image/png": "png", "image/webp": "webp", "video/mp4": "mp4", "video/quicktime": "mov", "video/webm": "webm" };

export interface StoredMedia extends MediaFacts { storageKey: string }

/** Facts of a stored file measured by ffprobe (size, dimensions, duration, frame rate). */
export async function measure(storageKey: string, mimeType: string): Promise<StoredMedia> {
  const storage = getStorageProvider();
  const bytes = await storage.getSize(storageKey);
  // A bucket's file is measured from a short-lived local copy.
  const file = await localCopy(storage, storageKey);
  const meta = await probeFile(file.path).finally(() => file.cleanup());
  return { storageKey, mimeType, bytes, width: meta.width, height: meta.height, duration: mimeType.startsWith("video/") ? meta.duration : null, fps: mimeType.startsWith("video/") ? meta.fps : null };
}

/** A rendered output ready for the composer: its files measured, kind, and the content's newest caption. */
export interface PublishSelection { outputId: string; contentId: string; name: string; kind: string; stale: boolean; caption: string; files: StoredMedia[] }

/** The composer's "Dari konten" media for one output of the workspace; null when it has no render. */
export async function publishSelection(outputId: string, workspaceId: string): Promise<PublishSelection | null> {
  const output = await outputInWorkspace(outputId, workspaceId).catch(() => null);
  const download = output ? await outputDownload(output.id) : null;
  if (!output || !download) return null;
  const [caption] = await db.select({ text: schema.captions.renderedContent }).from(schema.captions)
    .where(eq(schema.captions.contentId, output.contentId)).orderBy(desc(schema.captions.createdAt)).limit(1);
  // Cleaned-up or missing render files: say so instead of failing the page.
  const files = await Promise.all(download.files.map((file) => measure(file.storageKey, file.mimeType.includes("video") ? "video/mp4" : file.storageKey.endsWith(".png") ? "image/png" : "image/jpeg")))
    .catch((cause) => { throw cause instanceof PostInputError ? cause : new PostInputError("File hasil render tidak ditemukan. Render ulang dulu, lalu publikasikan."); });
  return { outputId: output.id, contentId: output.contentId, name: download.name, kind: download.kind, stale: Boolean(download.stale), caption: caption?.text || "", files };
}

export interface TargetInput { platform: SocialPlatform; options?: Record<string, unknown> }
export interface PostInput {
  caption: string;
  /** Instagram's and Facebook's post kind; TikTok is always a video. */
  instagramKind?: SocialKind;
  outputId?: string;
  uploads?: Array<{ storageKey: string; mimeType: string }>;
  targets: TargetInput[];
  scheduledAt?: Date | null;
}

const MIME_FROM_STORED: Record<string, string> = { png: "image/png", jpg: "image/jpeg", jpeg: "image/jpeg", webp: "image/webp", mp4: "video/mp4", mov: "video/quicktime", webm: "video/webm" };

async function mediaFor(workspaceId: string, input: PostInput): Promise<{ files: StoredMedia[]; uploaded: boolean; outputId: string | null; contentId: string | null }> {
  if (input.outputId) {
    const output = await outputInWorkspace(input.outputId, workspaceId);
    const download = await outputDownload(output.id);
    if (!download) throw new PostInputError("Desain ini belum dirender. Render dulu sebelum dipublikasikan.");
    const files = await Promise.all(download.files.map((file) => measure(file.storageKey, MIME_FROM_STORED[file.storageKey.split(".").pop()?.toLowerCase() || ""] || file.mimeType)));
    return { files, uploaded: false, outputId: output.id, contentId: output.contentId };
  }
  const uploads = input.uploads || [];
  if (!uploads.length) throw new PostInputError("Pilih hasil render atau unggah media.");
  const prefix = `social/${workspaceId}/`;
  if (uploads.some((upload) => !upload.storageKey.startsWith(prefix) || upload.storageKey.includes(".."))) throw new PostInputError("Media unggahan tidak dikenali.");
  const files = await Promise.all(uploads.map((upload) => measure(upload.storageKey, MIME_FROM_STORED[upload.storageKey.split(".").pop()?.toLowerCase() || ""] || "")));
  return { files, uploaded: true, outputId: null, contentId: null };
}

export async function createPost(workspaceId: string, userId: string, input: PostInput) {
  const caption = input.caption.trim();
  const platforms = [...new Set(input.targets.map((target) => target.platform))];
  if (!platforms.length) throw new PostInputError("Pilih minimal satu akun tujuan.");
  if (input.scheduledAt && input.scheduledAt.getTime() < Date.now() - 60_000) throw new PostInputError("Waktu jadwal sudah lewat.");
  if (input.scheduledAt && input.scheduledAt.getTime() > Date.now() + 90 * 24 * 3_600_000) throw new PostInputError("Jadwal maksimal 90 hari dari sekarang.");

  const accounts = await db.select().from(schema.socialAccounts)
    .where(and(eq(schema.socialAccounts.workspaceId, workspaceId), inArray(schema.socialAccounts.platform, platforms)));
  for (const platform of platforms) {
    const account = accounts.find((row) => row.platform === platform);
    const name = SOCIAL_PLATFORM_NAME[platform];
    if (!account || !account.secretData) throw new PostInputError(`Akun ${name} belum dihubungkan.`);
    if (account.status === "needs_login") throw new PostInputError(`Akun ${name} perlu login ulang di halaman Akun publikasi.`);
  }

  const media = await mediaFor(workspaceId, input);
  const kind: SocialKind = input.instagramKind || (media.files.length > 1 ? "carousel" : media.files[0]?.mimeType.startsWith("video/") ? "reels" : "photo");
  // TikTok may have its own caption (it drops line breaks, so people often shorten it); else the main one.
  const ttRaw = input.targets.find((target) => target.platform === "tiktok")?.options?.caption;
  const ttCaption = typeof ttRaw === "string" && ttRaw.trim() ? ttRaw.trim().slice(0, 2200) : caption;
  const igAccount = accounts.find((row) => row.platform === "instagram");
  const viaMeta = igAccount ? connectionOf(igAccount.metadata) === "meta_token" : false;
  const problems = platforms.flatMap((platform) => validateSocialMedia(platform, platform === "tiktok" ? "video" : kind, media.files, platform === "tiktok" ? ttCaption : caption, { connection: platform === "instagram" && viaMeta ? "meta_token" : null }));
  if (problems.length) throw new PostInputError("Media belum sesuai syarat platform.", problems);

  // Instagram options: collaborators (resolved to ids now, so a wrong username is caught here) and
  // sharing to Facebook. Stories take neither (IG-REF: collaborators not supported for Stories;
  // instagrapi's story uploads have no Facebook parameters).
  const igInput = input.targets.find((target) => target.platform === "instagram")?.options || {};
  const igOptions: Record<string, unknown> = {};
  if (platforms.includes("instagram")) {
    const collaborators = (Array.isArray(igInput.collaborators) ? igInput.collaborators : [])
      .map((name: unknown) => String(name).trim().replace(/^@/, "")).filter(Boolean);
    // Token accounts: Meta's API has no Story for non-Business accounts (learned from a refusal),
    // and neither Instagram music nor "also share to Facebook".
    if (viaMeta) {
      const storyRefused = (igAccount?.metadata as Record<string, unknown> | null)?.storyUnsupported === true;
      if (storyRefused && (kind === "story" || igInput.shareToStory === true)) throw new PostInputError(META_COPY.storyBusiness);
      if (readMusic(igInput.music) || igInput.shareToFacebook === true) throw new PostInputError("Musik dan Bagikan ke Facebook tidak tersedia lewat token Meta.");
    }
    if (collaborators.length) {
      if (kind === "story") throw new PostInputError("Story tidak mendukung kolaborator.");
      if (collaborators.length > SOCIAL_LIMITS.instagram.maxCollaborators) throw new PostInputError(`Maksimal ${SOCIAL_LIMITS.instagram.maxCollaborators} kolaborator.`);
      if (collaborators.some((name: string) => !/^[A-Za-z0-9._]{1,30}$/.test(name))) throw new PostInputError("Username kolaborator tidak valid.");
    }
    if (collaborators.length && viaMeta) {
      // Meta checks the usernames itself when the post is created; no lookup through a session.
      igOptions.collaborators = [...new Set(collaborators.map((name: string) => name.toLowerCase()))];
    } else if (collaborators.length) {
      const account = igAccount!;
      const secret = readSecret<InstagramSecret>(account)!;
      const resolved = await socialService().post<{ ids: Record<string, string>; missing: string[]; settings?: Record<string, unknown> | null }>(
        "/ig/resolve-users", { settings: secret.settings, proxy: secret.proxy || null, usernames: collaborators }, 60_000,
      ).catch(() => null);
      if (!resolved) throw new PostInputError("Kolaborator belum bisa diperiksa ke Instagram. Coba lagi sebentar.");
      if (resolved.settings) await db.update(schema.socialAccounts).set({ secretData: encryptSecret({ ...secret, settings: resolved.settings }) }).where(eq(schema.socialAccounts.id, account.id));
      if (resolved.missing.length) throw new PostInputError(`Akun Instagram tidak ditemukan: @${resolved.missing.join(", @")}.`);
      igOptions.collaborators = collaborators;
      igOptions.coauthorUserIds = collaborators.map((name: string) => resolved.ids[name]);
    }
    // "Bagikan juga ke Story": the worker makes the story once the feed post is out, as its Story
    // settings say (Buat post's Story step; checked against the account and the media here).
    Object.assign(igOptions, storyTargetOptions(igInput, { kind, connection: viaMeta ? "meta_token" : "session", file: media.files[0] }));
    if (igInput.shareToFacebook === true) {
      if (platforms.includes("facebook")) throw new PostInputError("Facebook sudah dicentang sebagai tujuan; matikan Bagikan juga ke Facebook supaya tidak tayang dua kali.");
      if (kind === "story") throw new PostInputError("Story tidak bisa dibagikan ke Facebook dari sini.");
      igOptions.shareToFacebook = true;
      const destination = typeof igInput.fbDestinationId === "string" ? igInput.fbDestinationId.trim() : "";
      if (destination) {
        if (!/^\d{5,30}$/.test(destination)) throw new PostInputError("ID tujuan Facebook harus berupa angka.");
        igOptions.fbDestinationId = destination;
        igOptions.fbDestinationType = igInput.fbDestinationType === "USER" ? "USER" : "PAGE";
      }
      // The composer starts from the destination this account used last.
      await saveFacebookPages(accounts.find((row) => row.platform === "instagram")!.id, { last: destination }).catch(() => undefined);
    }
    // "Musik": an Instagram track over a feed photo or carousel (chosen in the composer's search).
    const music = readMusic(igInput.music);
    if (music) {
      if (kind !== "photo" && kind !== "carousel") throw new PostInputError("Musik Instagram hanya untuk post foto dan carousel.");
      igOptions.music = music;
    }
  }

  const now = new Date();
  const postId = `sp_${Date.now()}_${Math.random().toString(36).slice(2, 8)}`;
  const runAt = input.scheduledAt && input.scheduledAt > now ? input.scheduledAt : now;
  const targets = platforms.map((platform) => {
    const account = accounts.find((row) => row.platform === platform)!;
    const options = platform === "instagram" ? { kind, ...igOptions } : platform === "facebook" ? targetOptions.facebook(input.targets.find((target) => target.platform === platform)?.options || {}, kind, media.files) : { ...(input.targets.find((target) => target.platform === platform)?.options || {}), caption: ttCaption === caption ? undefined : ttCaption };
    return {
      id: newTargetId(platform),
      workspaceId, postId, contentId: media.contentId, outputId: media.outputId, socialAccountId: account.id, platform,
      status: "queued" as TargetStatus, attempts: 0, scheduledAt: input.scheduledAt ?? null, options, createdAt: now, updatedAt: now,
    };
  });
  await db.transaction(async (tx) => {
    await tx.insert(schema.socialPosts).values({
      id: postId, workspaceId, createdBy: userId, caption,
      media: { kind, uploaded: media.uploaded, files: media.files }, sourceOutputId: media.outputId,
      scheduledAt: input.scheduledAt ?? null, status: "queued", createdAt: now, updatedAt: now,
    });
    await tx.insert(schema.publications).values(targets);
  });
  for (const target of targets) {
    await contentEngine.enqueueJob(JOB_FOR[target.platform] as any, { publicationId: target.id, workspaceId }, runAt);
  }
  return { id: postId, targets: targets.map((target) => target.id) };
}

/** Posts of a workspace with their targets, newest first. */
/** `only`: one post, or these. */
export async function listPosts(workspaceId: string, limit = 30, only?: string | string[]) {
  const posts = await db.select().from(schema.socialPosts)
    .where(only ? and(eq(schema.socialPosts.workspaceId, workspaceId), Array.isArray(only) ? inArray(schema.socialPosts.id, only) : eq(schema.socialPosts.id, only)) : eq(schema.socialPosts.workspaceId, workspaceId))
    .orderBy(desc(schema.socialPosts.createdAt), desc(schema.socialPosts.id)).limit(limit);
  if (!posts.length) return [];
  const targets = await db.select({
    id: schema.publications.id, postId: schema.publications.postId, platform: schema.publications.platform, status: schema.publications.status,
    attempts: schema.publications.attempts, postUrl: schema.publications.postUrl, error: schema.publications.error, options: schema.publications.options,
    publishedAt: schema.publications.publishedAt, scheduledAt: schema.publications.scheduledAt, updatedAt: schema.publications.updatedAt,
    outputId: schema.publications.outputId, settings: schema.publications.settings, responseMetadata: schema.publications.responseMetadata, contentId: schema.publications.contentId,
  }).from(schema.publications).where(inArray(schema.publications.postId, posts.map((post) => post.id)));
  // Files removed since (Hapus file, Setelah tayang): there is nothing left to send again.
  const contentIds = [...new Set(targets.map((target) => target.contentId).filter((id): id is string => Boolean(id)))];
  const purged = new Set(contentIds.length ? (await db.select({ id: schema.contents.id, at: schema.contents.mediaPurgedAt }).from(schema.contents).where(inArray(schema.contents.id, contentIds))).filter((row) => row.at).map((row) => row.id) : []);
  const filesGone = (postId: string) => targets.some((target) => target.postId === postId && target.contentId && purged.has(target.contentId));
  return posts.map((post) => ({
    id: post.id, caption: post.caption, scheduledAt: post.scheduledAt, createdAt: post.createdAt, sourceOutputId: post.sourceOutputId,
    /** The content it was made from; null for a post made from files. */
    contentId: targets.find((target) => target.postId === post.id && target.contentId)?.contentId ?? null,
    kind: jsonObject(post.media).kind,
    // Size and length too: Ubah Story's preview and "Video yang sama" need them.
    files: (jsonObject(post.media).files || []).map((file: StoredMedia) => ({ storageKey: file.storageKey, mimeType: file.mimeType, width: file.width, height: file.height, duration: file.duration, bytes: file.bytes })),
    // "Tandai sudah diposting": posted by hand, recorded here (no account; Hapus tanda instead of Coba lagi).
    manual: jsonObject(post.media).manual === true,
    // Where this post can still be sent (whether an account is connected there is the page's to know).
    sendTo: filesGone(post.id) ? [] : RESEND_PLATFORMS.filter((platform) => resendRefusal(platform, post.media, targets.filter((target) => target.postId === post.id)) === null),
    targets: targets.filter((target) => target.postId === post.id).map(({ settings, responseMetadata: _notes, contentId: _content, ...target }) => ({ ...target, options: jsonObject(target.options), manual: jsonObject(settings).manual === true })),
  }));
}

/** Outputs (of these) that already have a published post: Buat post lists them after the others. */
export async function publishedOutputIds(workspaceId: string, outputIds: string[]): Promise<Set<string>> {
  if (!outputIds.length) return new Set();
  const rows = await db.select({ outputId: schema.publications.outputId }).from(schema.publications)
    .where(and(eq(schema.publications.workspaceId, workspaceId), eq(schema.publications.status, "published"), inArray(schema.publications.outputId, outputIds)));
  return new Set(rows.map((row) => row.outputId).filter((id): id is string => Boolean(id) && outputIds.includes(id!)));
}

/** A target of a post in this workspace, or null. */
export async function targetInWorkspace(targetId: string, postId: string, workspaceId: string) {
  const [row] = await db.select().from(schema.publications)
    .where(and(eq(schema.publications.id, targetId), eq(schema.publications.postId, postId), eq(schema.publications.workspaceId, workspaceId))).limit(1);
  return row ?? null;
}

export async function requeueTarget(target: { id: string; platform: string; workspaceId: string | null }) {
  // The last attempt's notes go too: "held for its account" must not outlive the hold (it skips the profile check).
  await db.update(schema.publications).set({ status: "queued", error: null, responseMetadata: null, updatedAt: new Date() }).where(eq(schema.publications.id, target.id));
  await contentEngine.enqueueJob(JOB_FOR[target.platform as SocialPlatform] as any, { publicationId: target.id, workspaceId: target.workspaceId }, new Date());
}

const LEGACY_HELD = "Akun perlu dihubungkan ulang";

/** Held for its account: the account's session ended or was restricted before anything was posted. */
export function isHeldForAccount(target: { status: string; error?: string | null; responseMetadata?: unknown }) {
  return target.status === "needs_action" && (jsonObject(target.responseMetadata).held === "account" || (target.error || "").startsWith(LEGACY_HELD));
}

/** Targets of one account that wait for it to be connected again. */
export async function heldTargets(accountId: string, workspaceId: string) {
  const rows = await db.select().from(schema.publications)
    .where(and(eq(schema.publications.socialAccountId, accountId), eq(schema.publications.workspaceId, workspaceId), eq(schema.publications.status, "needs_action")));
  return rows.filter(isHeldForAccount);
}

/** Held targets per account of a workspace (Akun publikasi cards). */
export async function heldCounts(workspaceId: string) {
  const rows = await db.select().from(schema.publications)
    .where(and(eq(schema.publications.workspaceId, workspaceId), eq(schema.publications.status, "needs_action")));
  const counts: Record<string, number> = {};
  for (const row of rows.filter(isHeldForAccount)) counts[row.socialAccountId || ""] = (counts[row.socialAccountId || ""] || 0) + 1;
  return counts;
}

/** Queue every held target of an account again (it is active again; nothing of them was posted). */
export async function retryHeldTargets(accountId: string, workspaceId: string) {
  const targets = await heldTargets(accountId, workspaceId);
  for (const target of targets) await requeueTarget(target);
  return targets.length;
}

/** Did not go out, or nobody knows: what Publikasi lists under "Perlu dicek". */
const TROUBLE = ["failed", "needs_action"];
type Publication = typeof schema.publications.$inferSelect;

/**
 * Batalkan on targets that did not go out: nothing is sent any more and they leave "Perlu dicek".
 * What each one was, and since when, stays in its notes for Urungkan. Returns the ones it cancelled:
 * a target somebody is trying again by now is left alone.
 */
export async function giveUpTargets(targets: Publication[]): Promise<string[]> {
  const cancelled: string[] = [];
  for (const target of targets) {
    if (!TROUBLE.includes(target.status)) continue;
    const givenUp = { status: target.status, updatedAt: new Date(target.updatedAt).toISOString() };
    const [result] = await db.update(schema.publications).set({ status: "cancelled", updatedAt: new Date(), responseMetadata: { ...jsonObject(target.responseMetadata), givenUp } })
      .where(and(eq(schema.publications.id, target.id), eq(schema.publications.status, target.status)));
    if (result.affectedRows) cancelled.push(target.id);
  }
  return cancelled;
}

/** Batalkan for every target of these posts that did not go out. */
export async function giveUpPosts(workspaceId: string, postIds: string[]) {
  if (!postIds.length) return [];
  return giveUpTargets(await db.select().from(schema.publications)
    .where(and(eq(schema.publications.workspaceId, workspaceId), inArray(schema.publications.postId, postIds), inArray(schema.publications.status, TROUBLE))));
}

/** Urungkan: each target is what it was, its date included (old trouble is not news again). */
export async function restoreTargets(workspaceId: string, ids: string[]): Promise<number> {
  if (!ids.length) return 0;
  const targets = await db.select().from(schema.publications)
    .where(and(eq(schema.publications.workspaceId, workspaceId), inArray(schema.publications.id, ids), eq(schema.publications.status, "cancelled")));
  let restored = 0;
  for (const target of targets) {
    const { givenUp, ...notes } = jsonObject(target.responseMetadata);
    const updatedAt = new Date(givenUp?.updatedAt);
    if (target.status !== "cancelled" || !TROUBLE.includes(givenUp?.status) || Number.isNaN(updatedAt.getTime())) continue;
    const [result] = await db.update(schema.publications).set({ status: givenUp.status, updatedAt, responseMetadata: Object.keys(notes).length ? notes : null })
      .where(and(eq(schema.publications.id, target.id), eq(schema.publications.status, "cancelled")));
    restored += result.affectedRows ? 1 : 0;
  }
  return restored;
}

/** Moves the queued targets of a post to a new time (the old jobs see the new time and skip). */
export async function reschedulePost(postId: string, workspaceId: string, scheduledAt: Date) {
  if (scheduledAt.getTime() < Date.now() + 60_000) throw new PostInputError("Jadwal minimal 1 menit dari sekarang.");
  if (scheduledAt.getTime() > Date.now() + 90 * 24 * 3_600_000) throw new PostInputError("Jadwal maksimal 90 hari dari sekarang.");
  const targets = await db.select().from(schema.publications)
    .where(and(eq(schema.publications.postId, postId), eq(schema.publications.workspaceId, workspaceId), eq(schema.publications.status, "queued")));
  if (!targets.length) throw new PostInputError("Tidak ada target yang masih menunggu di post ini.");
  await db.update(schema.publications).set({ scheduledAt, updatedAt: new Date() }).where(inArray(schema.publications.id, targets.map((t) => t.id)));
  await db.update(schema.socialPosts).set({ scheduledAt, updatedAt: new Date() }).where(and(eq(schema.socialPosts.id, postId), eq(schema.socialPosts.workspaceId, workspaceId)));
  for (const target of targets) {
    await contentEngine.enqueueJob(JOB_FOR[target.platform as SocialPlatform] as any, { publicationId: target.id, workspaceId }, scheduledAt);
  }
  return targets.length;
}
