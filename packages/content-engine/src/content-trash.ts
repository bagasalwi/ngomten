import { db, schema } from "@mokusocial/database";
import { and, eq, inArray, isNotNull, lt } from "drizzle-orm";

/**
 * Tempat sampah (0045): Hapus moves a content here (deleted_at / deleted_by); it can be restored
 * for TRASH_DAYS, then the worker deletes it for good with its outputs and files.
 */
export const TRASH_DAYS = 30;
const PUBLISHED = ["published", "success", "posted"];

/** Why a content should not be deleted without force: it was downloaded or went live. */
export async function contentUsage(contentId: string): Promise<{ downloads: number; published: number }> {
  const [downloads, publications] = await Promise.all([
    db.select({ id: schema.contentDownloads.id }).from(schema.contentDownloads).where(eq(schema.contentDownloads.contentId, contentId)),
    db.select({ id: schema.publications.id }).from(schema.publications).where(and(eq(schema.publications.contentId, contentId), inArray(schema.publications.status, PUBLISHED))),
  ]);
  return { downloads: downloads.length, published: publications.length };
}

async function audit(eventType: string, entityType: string, entityId: string, actorId: string, details: Record<string, unknown>) {
  await db.insert(schema.auditLogs).values({
    id: `aud_${Date.now()}_${Math.random().toString(36).slice(2, 6)}`, eventType, entityType, entityId, actorId, details, createdAt: new Date(),
  });
}

/** Moves a content to Tempat sampah. */
export async function trashContent(contentId: string, actorId: string, details: Record<string, unknown> = {}, now = new Date()) {
  await db.update(schema.contents).set({ deletedAt: now, deletedBy: actorId }).where(eq(schema.contents.id, contentId));
  await audit("content.deleted", "content", contentId, actorId, { purgeAfterDays: TRASH_DAYS, ...details });
}

/** Takes a content out of Tempat sampah. */
export async function restoreContent(contentId: string, actorId: string, details: Record<string, unknown> = {}) {
  await db.update(schema.contents).set({ deletedAt: null, deletedBy: null }).where(eq(schema.contents.id, contentId));
  await audit("content.restored", "content", contentId, actorId, details);
}

/**
 * Deletes contents that sat in Tempat sampah longer than TRASH_DAYS (all workspaces, or one).
 * The content's own history goes with it; the workspace keeps a "content.purged" entry.
 */
export async function purgeTrash(deleteContent: (contentId: string) => Promise<unknown>, options: { workspaceId?: string; now?: Date; limit?: number } = {}) {
  const cutoff = new Date((options.now ?? new Date()).getTime() - TRASH_DAYS * 86_400_000);
  const rows = await db.select({ id: schema.contents.id, workspaceId: schema.contents.workspaceId, title: schema.contents.title, deletedBy: schema.contents.deletedBy, deletedAt: schema.contents.deletedAt })
    .from(schema.contents)
    .where(and(isNotNull(schema.contents.deletedAt), lt(schema.contents.deletedAt, cutoff), ...(options.workspaceId ? [eq(schema.contents.workspaceId, options.workspaceId)] : [])))
    .limit(options.limit ?? 50);
  for (const row of rows) {
    await deleteContent(row.id);
    await audit("content.purged", "workspace", row.workspaceId, "system", { contentId: row.id, title: row.title, deletedBy: row.deletedBy, deletedAt: row.deletedAt });
  }
  return rows.map((row) => row.id);
}
