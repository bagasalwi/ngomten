import { db, schema } from "@mokusocial/database";
import { and, desc, eq, inArray } from "drizzle-orm";
import { getStorageProvider, LocalStorageProvider } from "@mokusocial/storage";
import { probeFile } from "./media-probe";
import { contentEngine } from "@mokusocial/content-engine";
import { JobType } from "@mokusocial/shared";
import { validateSocialMedia, type MediaFacts, type SocialKind } from "@mokusocial/shared/src/social-limits";
import type { SocialPlatform, TargetStatus } from "@mokusocial/publishing/src/rules";
import { outputDownload } from "./render-downloads";
import { outputInWorkspace } from "./workspace";

/**
 * Social posts: what a member asked to publish, and one publication (target) per platform account.
 * The media is checked here, on the server, before anything is queued.
 */
export const JOB_FOR: Record<SocialPlatform, string> = { instagram: JobType.PUBLICATION_INSTAGRAM, tiktok: JobType.PUBLICATION_TIKTOK };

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
  if (!(storage instanceof LocalStorageProvider)) throw new PostInputError("Publikasi membutuhkan penyimpanan lokal.");
  const path = storage.getAbsoluteFilePath(storageKey);
  const bytes = await storage.getSize(storageKey);
  const meta = await probeFile(path);
  return { storageKey, mimeType, bytes, width: meta.width, height: meta.height, duration: mimeType.startsWith("video/") ? meta.duration : null, fps: mimeType.startsWith("video/") ? meta.fps : null };
}

export interface TargetInput { platform: SocialPlatform; options?: Record<string, unknown> }
export interface PostInput {
  caption: string;
  /** Instagram post kind; TikTok is always a video. */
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
    if (!download) throw new PostInputError("Output ini belum dirender. Render dulu sebelum dipublikasikan.");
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
    const name = platform === "instagram" ? "Instagram" : "TikTok";
    if (!account || !account.secretData) throw new PostInputError(`Akun ${name} belum dihubungkan.`);
    if (account.status === "needs_login") throw new PostInputError(`Akun ${name} perlu login ulang di halaman Akun publikasi.`);
  }

  const media = await mediaFor(workspaceId, input);
  const kind: SocialKind = input.instagramKind || (media.files.length > 1 ? "carousel" : media.files[0]?.mimeType.startsWith("video/") ? "reels" : "photo");
  const problems = platforms.flatMap((platform) => validateSocialMedia(platform, platform === "tiktok" ? "video" : kind, media.files, caption));
  if (problems.length) throw new PostInputError("Media belum sesuai syarat platform.", problems);

  const now = new Date();
  const postId = `sp_${Date.now()}_${Math.random().toString(36).slice(2, 8)}`;
  const runAt = input.scheduledAt && input.scheduledAt > now ? input.scheduledAt : now;
  const targets = platforms.map((platform) => {
    const account = accounts.find((row) => row.platform === platform)!;
    const options = { ...(input.targets.find((target) => target.platform === platform)?.options || {}), ...(platform === "instagram" ? { kind } : {}) };
    return {
      id: `pub_${platform.slice(0, 2)}_${Date.now()}_${Math.random().toString(36).slice(2, 8)}`,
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
export async function listPosts(workspaceId: string, limit = 30, postId?: string) {
  const posts = await db.select().from(schema.socialPosts)
    .where(postId ? and(eq(schema.socialPosts.workspaceId, workspaceId), eq(schema.socialPosts.id, postId)) : eq(schema.socialPosts.workspaceId, workspaceId))
    .orderBy(desc(schema.socialPosts.createdAt)).limit(limit);
  if (!posts.length) return [];
  const targets = await db.select({
    id: schema.publications.id, postId: schema.publications.postId, platform: schema.publications.platform, status: schema.publications.status,
    attempts: schema.publications.attempts, postUrl: schema.publications.postUrl, error: schema.publications.error, options: schema.publications.options,
    publishedAt: schema.publications.publishedAt, scheduledAt: schema.publications.scheduledAt, updatedAt: schema.publications.updatedAt,
  }).from(schema.publications).where(inArray(schema.publications.postId, posts.map((post) => post.id)));
  return posts.map((post) => ({
    id: post.id, caption: post.caption, scheduledAt: post.scheduledAt, createdAt: post.createdAt, sourceOutputId: post.sourceOutputId,
    kind: (post.media as any)?.kind, files: ((post.media as any)?.files || []).map((file: StoredMedia) => ({ storageKey: file.storageKey, mimeType: file.mimeType })),
    targets: targets.filter((target) => target.postId === post.id),
  }));
}

/** A target of a post in this workspace, or null. */
export async function targetInWorkspace(targetId: string, postId: string, workspaceId: string) {
  const [row] = await db.select().from(schema.publications)
    .where(and(eq(schema.publications.id, targetId), eq(schema.publications.postId, postId), eq(schema.publications.workspaceId, workspaceId))).limit(1);
  return row ?? null;
}

export async function requeueTarget(target: { id: string; platform: string; workspaceId: string | null }) {
  await db.update(schema.publications).set({ status: "queued", error: null, updatedAt: new Date() }).where(eq(schema.publications.id, target.id));
  await contentEngine.enqueueJob(JOB_FOR[target.platform as SocialPlatform] as any, { publicationId: target.id, workspaceId: target.workspaceId }, new Date());
}
