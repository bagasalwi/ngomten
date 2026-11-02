import { db, schema } from "@mokusocial/database";
import { and, eq } from "drizzle-orm";
import { CONTENT_ORIGIN_KEY, SOURCE_POST_KEY, suggestContentOrigin, type SourcePost } from "@mokusocial/shared/src/source-post";

/**
 * Keeps an imported X post with the content (content_metadata "x_post", the newest row wins) and,
 * when the post or its replies point to an origin (AI, fan made), an automatic suggestion for
 * "Asal konten" (source "auto", unconfirmed). A person's own choice is never overwritten.
 */
export async function storeSourcePost(contentId: string, post: SourcePost): Promise<void> {
  const now = new Date();
  await db.insert(schema.contentMetadata).values({
    id: `cmd_${Date.now()}_xpost_${Math.random().toString(36).slice(2, 6)}`,
    contentId, category: "source", key: SOURCE_POST_KEY, value: JSON.stringify(post),
    sourceName: "fxtwitter", sourceUrl: post.url || null, confidence: 1, verifiedAt: now, createdAt: now,
  });
  const suggestion = suggestContentOrigin(post);
  if (!suggestion) return;
  const [chosen] = await db.select({ id: schema.contentMetadata.id }).from(schema.contentMetadata)
    .where(and(eq(schema.contentMetadata.contentId, contentId), eq(schema.contentMetadata.key, CONTENT_ORIGIN_KEY), eq(schema.contentMetadata.sourceName, "manual"))).limit(1);
  if (chosen) return;
  await db.insert(schema.contentMetadata).values({
    id: `cmd_${Date.now()}_origin_${Math.random().toString(36).slice(2, 6)}`,
    contentId, category: "source", key: CONTENT_ORIGIN_KEY, value: suggestion.origin,
    sourceName: "auto", sourceUrl: post.url || null, confidence: 0.6, verifiedAt: null, createdAt: now,
  });
}
