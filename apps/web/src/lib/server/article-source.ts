import { db, schema } from "@mokusocial/database";
import { and, desc, eq } from "drizzle-orm";
import { siteNameFromUrl } from "@mokusocial/shared";

export interface ArticleSource { url: string; name: string }

/** The "Sumber: <url>" line a feed article's text ends with (itemToContentRequest). */
const SOURCE_LINE = /^Sumber:\s*(https?:\/\/\S+)\s*$/m;

/**
 * The website a content came from (Draft sumber → Jadikan konten, or an auto-content feed): the
 * article's URL and the site's name ("Variety"), which becomes the slides' "Sumber". Null when the
 * content did not come from an article.
 */
export async function articleSourceFor(contentId: string): Promise<ArticleSource | null> {
  // Feed articles only: video sources (YouTube, TikTok, X) credit the platform their own way.
  const [item] = await db.select({ url: schema.sourceMonitorItems.url }).from(schema.sourceMonitorItems)
    .innerJoin(schema.sourceMonitors, eq(schema.sourceMonitors.id, schema.sourceMonitorItems.monitorId))
    .where(and(eq(schema.sourceMonitorItems.contentId, contentId), eq(schema.sourceMonitors.kind, "rss")))
    .orderBy(desc(schema.sourceMonitorItems.createdAt)).limit(1);
  let url = item?.url || "";
  if (!url) {
    const [content] = await db.select({ sourceText: schema.contents.sourceText }).from(schema.contents).where(eq(schema.contents.id, contentId)).limit(1);
    url = content?.sourceText?.match(SOURCE_LINE)?.[1] || "";
  }
  const name = siteNameFromUrl(url);
  return url && name ? { url, name } : null;
}
