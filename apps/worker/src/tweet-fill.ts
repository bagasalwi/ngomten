import { db, schema } from "@mokusocial/database";
import { fetchTweetCard, type TweetCard } from "@mokusocial/source-adapters";
import { and, asc, eq } from "drizzle-orm";

/** A Tweet slide filled from the tweet: its author, text and counts; the photo only into an empty slot. */
export function tweetSlideContent(current: Record<string, unknown>, card: TweetCard, photoAssetId?: string): Record<string, unknown> {
  return { ...current, ...card.fields, image: current.image || photoAssetId || "" };
}

/**
 * Tweet outputs of content made from an X link: the first page takes the tweet, and the tweet's
 * first photo (imported with the content's media) when the page has none. Marked tweetFilled so a
 * later reprocess keeps what a person changed; "Ambil tweet" in the editor fetches it again.
 */
export async function fillTweetOutputs(contentId: string, sourceUrl: string, outputs: Array<{ id: string; config: unknown }>, fetchCard: (url: string) => Promise<TweetCard> = fetchTweetCard) {
  const card = await fetchCard(sourceUrl);
  const photos = await db.select({ id: schema.mediaAssets.id, metadata: schema.mediaAssets.metadata }).from(schema.mediaAssets)
    .where(and(eq(schema.mediaAssets.contentId, contentId), eq(schema.mediaAssets.role, "source"), eq(schema.mediaAssets.type, "image")));
  const photo = [...photos].sort((a, b) => Number((a.metadata as any)?.mediaIndex ?? 99) - Number((b.metadata as any)?.mediaIndex ?? 99))[0];
  for (const output of outputs) {
    const [slide] = await db.select().from(schema.carouselSlides).where(eq(schema.carouselSlides.outputId, output.id)).orderBy(asc(schema.carouselSlides.position)).limit(1);
    if (slide) {
      await db.update(schema.carouselSlides).set({ content: tweetSlideContent((slide.content || {}) as Record<string, unknown>, card, photo?.id), updatedAt: new Date() }).where(eq(schema.carouselSlides.id, slide.id));
    }
    await db.update(schema.contentOutputs).set({ config: { ...((output.config || {}) as Record<string, unknown>), tweetFilled: true }, updatedAt: new Date() }).where(eq(schema.contentOutputs.id, output.id));
  }
}
