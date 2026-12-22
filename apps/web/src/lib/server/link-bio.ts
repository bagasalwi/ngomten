import { db, schema } from "@ngomten/database";
import { and, desc, eq, isNotNull } from "drizzle-orm";
import { workspaceBrand } from "@ngomten/content-engine";
import { jsonObject } from "@ngomten/publishing";
import { getThumbnail } from "./thumbnail";

/**
 * Link in bio: a public page per workspace (/b/<slug>) with the brand, its social accounts, a list
 * of links and the latest published posts (each opens the post on Instagram or TikTok). Off until
 * a workspace admin switches it on (workspaces.link_bio).
 */
export interface LinkBio { enabled: boolean; description: string; links: Array<{ label: string; url: string }>; showPosts: boolean }

export const LINK_BIO_LIMITS = { links: 12, label: 60, url: 500, description: 200 } as const;

export function normalizeLinkBio(raw: unknown): LinkBio {
  const value = jsonObject(raw);
  const links = (Array.isArray(value.links) ? value.links : [])
    .map((link: any) => ({ label: String(link?.label ?? "").trim().slice(0, LINK_BIO_LIMITS.label), url: String(link?.url ?? "").trim().slice(0, LINK_BIO_LIMITS.url) }))
    .filter((link: { label: string; url: string }) => link.label && safeUrl(link.url))
    .slice(0, LINK_BIO_LIMITS.links);
  return {
    enabled: value.enabled === true,
    description: typeof value.description === "string" ? value.description.trim().slice(0, LINK_BIO_LIMITS.description) : "",
    links,
    showPosts: value.showPosts !== false,
  };
}

/** Only http(s) links (no javascript:, data: or relative paths) on a public page. */
export function safeUrl(url: string): boolean {
  try { const parsed = new URL(url); return parsed.protocol === "https:" || parsed.protocol === "http:"; } catch { return false; }
}

export function validateLinkBio(body: any): LinkBio | { error: string } {
  const links = Array.isArray(body?.links) ? body.links : [];
  if (links.length > LINK_BIO_LIMITS.links) return { error: `Maksimal ${LINK_BIO_LIMITS.links} tautan.` };
  for (const link of links) {
    const label = String(link?.label ?? "").trim(), url = String(link?.url ?? "").trim();
    if (!label && !url) continue;
    if (!label) return { error: "Setiap tautan perlu judul." };
    if (!safeUrl(url)) return { error: `Alamat tautan "${label}" harus diawali https://.` };
  }
  return normalizeLinkBio(body);
}

export async function linkBioFor(workspaceId: string): Promise<LinkBio> {
  const [row] = await db.select({ linkBio: schema.workspaces.linkBio }).from(schema.workspaces).where(eq(schema.workspaces.id, workspaceId)).limit(1);
  return normalizeLinkBio(row?.linkBio);
}

export async function saveLinkBio(workspaceId: string, bio: LinkBio) {
  await db.update(schema.workspaces).set({ linkBio: bio }).where(eq(schema.workspaces.id, workspaceId));
}

export interface BioPost { id: string; text: string; publishedAt: string; kind: string; links: Array<{ platform: string; url: string }> }

/** The latest published posts (feed only, newest first), one card per post with its platforms. */
async function latestPosts(workspaceId: string, limit = 12): Promise<BioPost[]> {
  const rows = await db.select({
    postId: schema.publications.postId, platform: schema.publications.platform, url: schema.publications.postUrl,
    publishedAt: schema.publications.publishedAt, options: schema.publications.options, caption: schema.socialPosts.caption, media: schema.socialPosts.media,
  }).from(schema.publications)
    .innerJoin(schema.socialPosts, eq(schema.socialPosts.id, schema.publications.postId))
    .where(and(eq(schema.publications.workspaceId, workspaceId), eq(schema.publications.status, "published"), isNotNull(schema.publications.postUrl)))
    .orderBy(desc(schema.publications.publishedAt)).limit(limit * 6); // up to three platforms and two Stories per post
  const posts = new Map<string, BioPost>();
  for (const row of rows) {
    const options = jsonObject(row.options);
    if (!row.postId || !row.url || options.kind === "story" || options.storyOf) continue;
    const post = posts.get(row.postId) ?? { id: row.postId, text: firstLine(row.caption), publishedAt: (row.publishedAt ?? new Date()).toISOString(), kind: String(jsonObject(row.media).kind || ""), links: [] };
    if (!post.links.some((link) => link.platform === row.platform)) post.links.push({ platform: row.platform, url: row.url });
    posts.set(row.postId, post);
    if (posts.size >= limit) break;
  }
  return [...posts.values()];
}

const firstLine = (caption: string | null) => (caption || "").split(/\r?\n/).map((line) => line.trim()).find(Boolean)?.slice(0, 120) || "";

/** Everything the public page shows, or null when the workspace has no page (or it is off). */
export async function publicLinkBio(slug: string) {
  const [workspace] = await db.select({ id: schema.workspaces.id, name: schema.workspaces.name, slug: schema.workspaces.slug, linkBio: schema.workspaces.linkBio })
    .from(schema.workspaces).where(eq(schema.workspaces.slug, slug)).limit(1);
  if (!workspace) return null;
  const bio = normalizeLinkBio(workspace.linkBio);
  if (!bio.enabled) return null;
  const brand = await workspaceBrand(workspace.id);
  return { workspace: { name: brand.name || workspace.name, slug: workspace.slug }, brand, bio, posts: bio.showPosts ? await latestPosts(workspace.id) : [] };
}

/** A post's picture for the public page (the list thumbnail, cached), only for a post the page shows. */
export async function bioThumbnail(slug: string, postId: string): Promise<Buffer | null> {
  const page = await publicLinkBio(slug);
  if (!page || !page.posts.some((post) => post.id === postId)) return null;
  const [post] = await db.select({ media: schema.socialPosts.media }).from(schema.socialPosts).where(eq(schema.socialPosts.id, postId)).limit(1);
  const file = (jsonObject(post?.media).files || [])[0] as { storageKey?: string; mimeType?: string } | undefined;
  if (!file?.storageKey) return null;
  return getThumbnail({ id: postId, contentId: "link-bio", storageKey: file.storageKey, type: String(file.mimeType || "").startsWith("video/") ? "video" : "image" }).catch(() => null);
}
