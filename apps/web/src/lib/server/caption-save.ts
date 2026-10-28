/**
 * Writing a caption as the content's current one (the newest captions row): the row, the headline
 * and copyright synced to designs that still show a placeholder, the content's title and stage.
 * One transaction, used by POST /api/content/[id]/captions and "Pakai yang ini".
 */
import { db, schema } from "@mokusocial/database";
import { captionSyncedConfig } from "@mokusocial/content-engine";
import { usableFact, type VerifiedFacts } from "@mokusocial/caption-engine";
import { ContentStatus } from "@mokusocial/shared";
import { eq } from "drizzle-orm";

type CaptionRow = typeof schema.captions.$inferInsert;

export function newCaptionId(): string {
  return `cap_${Date.now()}_${Math.random().toString(36).slice(2, 6)}`;
}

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

/**
 * Inserts `caption` and makes it current. `sync.copyright` goes to the designs' source line;
 * pass undefined to leave it (e.g. an editorial fallback such as "© Production Committee").
 */
export async function saveCurrentCaption(
  content: { id: string; title?: string | null },
  caption: CaptionRow,
  sync: { headline?: string | null; copyright?: string | null },
  afterInsert?: (tx: typeof db) => Promise<void>,
): Promise<void> {
  // One transaction: a failure after the caption is written must not leave it behind, or every
  // retry adds another copy of the same caption.
  await db.transaction(async (tx) => {
    await tx.insert(schema.captions).values(caption);
    const outputs = await tx
      .select()
      .from(schema.contentOutputs)
      .where(eq(schema.contentOutputs.contentId, content.id));

    // Auto-sync the AI headline and copyright to outputs that still show a placeholder.
    if (sync.headline) {
      for (const out of outputs) {
        await tx
          .update(schema.contentOutputs)
          .set({
            config: captionSyncedConfig(out.config as Record<string, any>, { headline: sync.headline, copyright: sync.copyright }, content.title),
            updatedAt: new Date(),
          })
          .where(eq(schema.contentOutputs.id, out.id));
      }
    }

    const hasVideo = outputs.some((output) => output.type === "video");
    await tx
      .update(schema.contents)
      .set({
        ...(sync.headline ? { title: sync.headline } : {}),
        contentStatus: hasVideo ? ContentStatus.EDITING : ContentStatus.CAPTION_READY,
        updatedAt: new Date(),
      })
      .where(eq(schema.contents.id, content.id));
    await afterInsert?.(tx as unknown as typeof db);
  });
}
