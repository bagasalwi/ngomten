import { db, schema } from "@ngomten/database";
import { and, eq, inArray, isNotNull, isNull } from "drizzle-orm";

/**
 * Arsip (0053): a finished content leaves the Konten list; nothing of it is deleted, and it can be
 * taken out again. Setelah tayang does it by itself (actor "system").
 * Returns the ids that changed: contents of this workspace, outside Tempat sampah.
 */
export async function setContentsArchived(contentIds: string[], workspaceId: string, actorId: string, archived: boolean, details: Record<string, unknown> = {}, now = new Date()): Promise<string[]> {
  if (!contentIds.length) return [];
  const rows = await db.select({ id: schema.contents.id }).from(schema.contents).where(and(
    inArray(schema.contents.id, contentIds), eq(schema.contents.workspaceId, workspaceId), isNull(schema.contents.deletedAt),
    archived ? isNull(schema.contents.archivedAt) : isNotNull(schema.contents.archivedAt),
  ));
  const ids = rows.map((row) => row.id);
  if (!ids.length) return [];
  await db.update(schema.contents).set(archived ? { archivedAt: now, archivedBy: actorId } : { archivedAt: null, archivedBy: null }).where(inArray(schema.contents.id, ids));
  await db.insert(schema.auditLogs).values(ids.map((id, index) => ({
    id: `aud_${now.getTime()}_${index}_${Math.random().toString(36).slice(2, 6)}`, eventType: archived ? "content.archived" : "content.unarchived", entityType: "content", entityId: id, actorId, details, createdAt: now,
  })));
  return ids;
}
