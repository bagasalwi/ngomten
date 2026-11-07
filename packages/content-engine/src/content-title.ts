import { db, schema } from "@mokusocial/database";
import { asc, eq } from "drizzle-orm";
import { outputHeadline, titleFromHeadline } from "@mokusocial/shared";

type Db = typeof db;

/**
 * Keeps a content's name on its first output's headline (0045), unless a person renamed it
 * (title_locked). Called after a headline changes (editor, API, AI caption) — the name never goes
 * back to empty: an output without a headline leaves the current name.
 * Returns the name after the sync and whether it changed.
 */
export async function syncContentTitle(contentId: string, database: Db = db): Promise<{ title: string | null; changed: boolean }> {
  const [content] = await database.select({ title: schema.contents.title, titleLocked: schema.contents.titleLocked })
    .from(schema.contents).where(eq(schema.contents.id, contentId)).limit(1);
  if (!content) return { title: null, changed: false };
  if (content.titleLocked) return { title: content.title, changed: false };
  const [first] = await database.select({ id: schema.contentOutputs.id, config: schema.contentOutputs.config })
    .from(schema.contentOutputs).where(eq(schema.contentOutputs.contentId, contentId))
    .orderBy(asc(schema.contentOutputs.createdAt), asc(schema.contentOutputs.id)).limit(1);
  if (!first) return { title: content.title, changed: false };
  let headline = outputHeadline(first);
  if (!headline) {
    const [slide] = await database.select({ content: schema.carouselSlides.content }).from(schema.carouselSlides)
      .where(eq(schema.carouselSlides.outputId, first.id)).orderBy(asc(schema.carouselSlides.position)).limit(1);
    headline = outputHeadline(first, slide);
  }
  if (!headline || headline === content.title) return { title: content.title, changed: false };
  await database.update(schema.contents).set({ title: headline }).where(eq(schema.contents.id, contentId));
  return { title: headline, changed: true };
}

/** The name an AI caption headline gives, unless the content was renamed by hand. */
export function aiTitleUpdate(content: { titleLocked?: boolean | null }, headline: unknown): { title?: string } {
  if (content.titleLocked) return {};
  const title = titleFromHeadline(headline);
  return title ? { title } : {};
}
