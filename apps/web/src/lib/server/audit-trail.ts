import { db, schema } from "@mokusocial/database";
import { and, desc, eq, gt } from "drizzle-orm";
import { actorDetails, type Actor } from "./actor";

/**
 * Riwayat aktivitas with values (spec 7 Nov 2026, point 9): a change to headline, category,
 * source or caption is one audit entry `{ before, after, actor }` on the content. The editor saves
 * while a person types, so changes to the same thing by the same person within COALESCE_MS extend
 * the last entry (its `after`) instead of adding one per keystroke; `before` stays the value from
 * before the first change, which is what Urungkan puts back.
 */
const COALESCE_MS = 2 * 60_000;

export const TRACKED_OUTPUT_FIELDS = ["headline", "category", "source", "taglineCopy"] as const;
export const TRACKED_SLIDE_FIELDS = ["headline", "title", "category", "source"] as const;

const parse = (value: unknown): Record<string, any> => {
  if (typeof value === "string") { try { return JSON.parse(value); } catch { return {}; } }
  return value && typeof value === "object" ? (value as Record<string, any>) : {};
};

/** The tracked keys whose value differs between two objects: { before, after } or null. */
export function changedFields(previous: unknown, next: unknown, keys: readonly string[]): { before: Record<string, unknown>; after: Record<string, unknown> } | null {
  const a = parse(previous), b = parse(next);
  const before: Record<string, unknown> = {}, after: Record<string, unknown> = {};
  for (const key of keys) {
    if (!(key in b)) continue;
    const old = a[key] ?? null, value = b[key] ?? null;
    if (JSON.stringify(old) === JSON.stringify(value)) continue;
    before[key] = old;
    after[key] = value;
  }
  return Object.keys(after).length ? { before, after } : null;
}

/**
 * Records a change on a content. `target` names what changed (an output, a slide, a caption);
 * the same eventType + target + actor within two minutes extends the last entry.
 */
export async function recordChange(input: { contentId: string; eventType: string; target: string; actor: Actor; before: Record<string, unknown>; after: Record<string, unknown>; extra?: Record<string, unknown>; now?: Date }) {
  const now = input.now ?? new Date();
  const [recent] = await db.select({ id: schema.auditLogs.id, details: schema.auditLogs.details }).from(schema.auditLogs)
    .where(and(eq(schema.auditLogs.entityId, input.contentId), eq(schema.auditLogs.eventType, input.eventType), eq(schema.auditLogs.actorId, input.actor.userId), gt(schema.auditLogs.createdAt, new Date(now.getTime() - COALESCE_MS))))
    .orderBy(desc(schema.auditLogs.createdAt)).limit(1);
  const details = recent ? parse(recent.details) : null;
  if (recent && details?.target === input.target && !details?.undone) {
    // Keys first changed in this edit keep their original value; every key shows its newest value.
    const before = { ...input.before, ...(details.before || {}) };
    const after = { ...(details.after || {}), ...input.after };
    // Back where it started: nothing left to show or undo for that key.
    for (const key of Object.keys(after)) if (JSON.stringify(before[key] ?? null) === JSON.stringify(after[key] ?? null)) { delete before[key]; delete after[key]; }
    await db.update(schema.auditLogs).set({ details: { ...details, before, after, updatedAt: now.toISOString() } }).where(eq(schema.auditLogs.id, recent.id));
    return recent.id;
  }
  const id = `aud_${now.getTime()}_${Math.random().toString(36).slice(2, 6)}`;
  await db.insert(schema.auditLogs).values({
    id, eventType: input.eventType, entityType: "content", entityId: input.contentId, actorId: input.actor.userId,
    details: { target: input.target, ...input.extra, before: input.before, after: input.after, ...actorDetails(input.actor) },
    createdAt: now,
  });
  return id;
}
