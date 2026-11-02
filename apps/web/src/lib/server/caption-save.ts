/**
 * Writing a caption as the content's current one (the newest captions row): the row, the headline
 * and copyright synced to designs that still show a placeholder, the content's title and stage.
 * One transaction, used by POST /api/content/[id]/captions and "Pakai yang ini".
 */
import { db, schema } from "@mokusocial/database";
import { usableFact, type VerifiedFacts } from "@mokusocial/caption-engine";
import { eq } from "drizzle-orm";

// Moved to content-engine (the worker uses them too).
export { newCaptionId, saveCurrentCaption } from "@mokusocial/content-engine";

/** Manual facts confirmed for this generation, stored unless the latest stored value is the same. */
export async function persistManualFacts(contentId: string, manualFacts: VerifiedFacts, storedFacts: VerifiedFacts): Promise<number> {
  const rows: (typeof schema.contentMetadata.$inferInsert)[] = [];
  const now = new Date();
  const maybeInsert = (key: string, category: string, value: string | undefined, existing?: string) => {
    if (!value || value === existing) return;
    rows.push({
      id: `cmd_${Date.now()}_${key}_${Math.random().toString(36).slice(2, 6)}`,
      contentId,
      category,
      key,
      value,
      sourceName: "manual",
      confidence: 1,
      verifiedAt: now,
      createdAt: now,
    } as typeof schema.contentMetadata.$inferInsert);
  };
  maybeInsert("title", "production", manualFacts.title?.value, usableFact(storedFacts.title));
  maybeInsert("studio", "production", manualFacts.studio?.value, usableFact(storedFacts.studio));
  maybeInsert("genre_status", "production", manualFacts.genreStatus?.value, usableFact(storedFacts.genreStatus));
  maybeInsert("release_date", "production", manualFacts.release?.value, usableFact(storedFacts.release));
  maybeInsert("format", "production", manualFacts.format?.value, usableFact(storedFacts.format));
  if (manualFacts.entityType) maybeInsert("entity_type", "production", manualFacts.entityType, storedFacts.entityType);
  if (manualFacts.copyright?.length) {
    const joined = manualFacts.copyright.map((c) => c.value).join(" | ");
    const existingCopyright = (storedFacts.copyright ?? []).map((c) => c.value).join(" | ");
    maybeInsert("copyright", "legal", joined, existingCopyright || undefined);
  }
  if (rows.length) await db.insert(schema.contentMetadata).values(rows);
  return rows.length;
}
