import { db, schema } from "@mokusocial/database";
import { and, desc, eq, inArray } from "drizzle-orm";
import { isManualPublication } from "../publication-summary";
import { outputDownload } from "./render-downloads";

/**
 * "Tandai sudah diposting": a render posted by hand (saved to the phone, shared to Instagram or
 * TikTok) recorded as a publication, so Konten, the editor and Publikasi show it like a post sent
 * from here. One social post with a target per platform: status published, settings.manual, no
 * social account (migration 0041), the render files as its media.
 */
export type ManualPlatform = "instagram" | "tiktok";
export const MANUAL_PLATFORMS: readonly ManualPlatform[] = ["instagram", "tiktok"];
export interface ManualPostInput { platforms: ManualPlatform[]; links: Partial<Record<ManualPlatform, string>>; publishedAt: Date; caption: string }

const NAME: Record<ManualPlatform, string> = { instagram: "Instagram", tiktok: "TikTok" };
const HOSTS: Record<ManualPlatform, RegExp> = { instagram: /(^|\.)(instagram\.com|instagr\.am)$/i, tiktok: /(^|\.)tiktok\.com$/i };
/** A phone's clock may run a little ahead of the server's. */
const FUTURE_SLACK_MS = 5 * 60_000;

/** The request body of POST /api/outputs/<id>/manual-posts, checked (Indonesian errors). */
export function parseManualPost(body: unknown, now = new Date()): { input: ManualPostInput } | { error: string } {
  const value = (body && typeof body === "object" ? body : {}) as Record<string, any>;
  const platforms = [...new Set(Array.isArray(value.platforms) ? value.platforms : [])].filter((platform): platform is ManualPlatform => MANUAL_PLATFORMS.includes(platform));
  if (!platforms.length) return { error: "Pilih Instagram, TikTok, atau keduanya." };
  const links: Partial<Record<ManualPlatform, string>> = {};
  for (const platform of platforms) {
    const raw = typeof value.links?.[platform] === "string" ? value.links[platform].trim() : "";
    if (!raw) continue;
    let url: URL;
    try { url = new URL(raw); } catch { return { error: `Link ${NAME[platform]} tidak valid. Tempel alamat post-nya, mis. https://www.${platform}.com/…` }; }
    if (!/^https?:$/.test(url.protocol) || !HOSTS[platform].test(url.hostname)) return { error: `Link ${NAME[platform]} harus alamat post dari ${platform}.com.` };
    if (url.href.length > 500) return { error: `Link ${NAME[platform]} terlalu panjang.` };
    links[platform] = url.href;
  }
  let publishedAt = now;
  if (value.publishedAt != null && value.publishedAt !== "") {
    publishedAt = new Date(value.publishedAt);
    if (Number.isNaN(publishedAt.getTime()) || publishedAt.getFullYear() < 2010) return { error: "Waktu tayang tidak valid." };
    if (publishedAt.getTime() > now.getTime() + FUTURE_SLACK_MS) return { error: "Waktu tayang belum terjadi. Pilih sekarang atau waktu sebelumnya." };
  }
  const caption = typeof value.caption === "string" ? value.caption.slice(0, 5000) : "";
  return { input: { platforms, links, publishedAt, caption } };
}

/** Every publication of a content, newest first (the content page's `publications`). */
export function contentPublicationRows(contentId: string) {
  return db.select().from(schema.publications).where(eq(schema.publications.contentId, contentId)).orderBy(desc(schema.publications.createdAt));
}

async function audit(eventType: string, contentId: string, actorId: string, details: Record<string, unknown>) {
  await db.insert(schema.auditLogs).values({
    id: `aud_${Date.now()}_${Math.random().toString(36).slice(2, 6)}`, eventType, entityType: "content", entityId: contentId, actorId, details,
    // DB default is the server time (WIB); timestamps are UTC (drizzle).
    createdAt: new Date(),
  }).catch((error) => console.error("Audit log failed", error));
}

/**
 * Records the output as posted on each platform. A platform already marked by hand for this output
 * is updated (time, link) instead of marked twice. Returns the ids it created and updated.
 */
export async function markPosted(options: {
  workspaceId: string;
  userId: string;
  output: { id: string; contentId: string; type: string; config?: unknown };
  input: ManualPostInput;
}): Promise<{ created: string[]; updated: string[] }> {
  const { workspaceId, userId, output, input } = options;
  const now = new Date();
  const existing = (await db.select().from(schema.publications)
    .where(and(eq(schema.publications.outputId, output.id), eq(schema.publications.workspaceId, workspaceId), inArray(schema.publications.platform, input.platforms))))
    .filter(isManualPublication);
  const updated: string[] = [];
  for (const platform of input.platforms) {
    const row = existing.find((other) => other.platform === platform);
    if (!row) continue;
    await db.update(schema.publications).set({ status: "published", publishedAt: input.publishedAt, postUrl: input.links[platform] ?? null, updatedAt: now })
      .where(eq(schema.publications.id, row.id));
    updated.push(row.id);
  }
  const fresh = input.platforms.filter((platform) => !existing.some((row) => row.platform === platform));
  const created: string[] = [];
  if (fresh.length) {
    const download = await outputDownload(output.id);
    const kind = download?.kind ?? (output.type === "video" ? "video" : "image");
    const postId = `sp_mn_${Date.now()}_${Math.random().toString(36).slice(2, 8)}`;
    const targets = fresh.map((platform) => ({
      id: `pub_mn_${platform.slice(0, 2)}_${Date.now()}_${Math.random().toString(36).slice(2, 8)}`,
      workspaceId, postId, contentId: output.contentId, outputId: output.id, socialAccountId: null, platform,
      status: "published", attempts: 0, publishedAt: input.publishedAt, postUrl: input.links[platform] ?? null,
      settings: { manual: true, markedBy: userId },
      options: { kind: kind === "video" ? (platform === "instagram" ? "reels" : "video") : kind === "carousel" ? "carousel" : "photo" },
      createdAt: now, updatedAt: now,
    }));
    await db.transaction(async (tx) => {
      await tx.insert(schema.socialPosts).values({
        id: postId, workspaceId, createdBy: userId, caption: input.caption,
        media: { kind: kind === "video" ? "video" : kind === "carousel" ? "carousel" : "photo", uploaded: false, manual: true, files: (download?.files || []).map((file) => ({ storageKey: file.storageKey, mimeType: file.mimeType })) },
        sourceOutputId: output.id, scheduledAt: null, status: "published", createdAt: now, updatedAt: now,
      });
      await tx.insert(schema.publications).values(targets);
    });
    created.push(...targets.map((target) => target.id));
  }
  await audit("content.posted_manually", output.contentId, userId, { outputId: output.id, platforms: input.platforms, publishedAt: input.publishedAt.toISOString() });
  return { created, updated };
}

/** Removes a manual mark of this output (never a post sent from here). False when there is none. */
export async function removeManualPost(options: { workspaceId: string; userId: string; output: { id: string; contentId: string }; publicationId: string }): Promise<boolean> {
  const { workspaceId, userId, output, publicationId } = options;
  const [row] = await db.select().from(schema.publications)
    .where(and(eq(schema.publications.id, publicationId), eq(schema.publications.outputId, output.id), eq(schema.publications.workspaceId, workspaceId))).limit(1);
  if (!row || !isManualPublication(row)) return false;
  await db.delete(schema.publications).where(eq(schema.publications.id, row.id));
  // Its post goes too once no platform is left on it.
  if (row.postId) {
    const rest = await db.select({ id: schema.publications.id }).from(schema.publications).where(eq(schema.publications.postId, row.postId)).limit(1);
    if (!rest.length) await db.delete(schema.socialPosts).where(and(eq(schema.socialPosts.id, row.postId), eq(schema.socialPosts.workspaceId, workspaceId)));
  }
  await audit("content.manual_post_removed", output.contentId, userId, { outputId: output.id, platform: row.platform });
  return true;
}
