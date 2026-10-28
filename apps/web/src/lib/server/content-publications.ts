import { db, schema } from "@mokusocial/database";
import { inArray } from "drizzle-orm";
import { summarizePublications, type PublicationSummary } from "../publication-summary";

/** Where a content stands on social media, for the content list's Publikasi column. */
export { summarizePublications, type PublicationSummary };

export async function contentPublications(contentIds: string[]): Promise<Map<string, PublicationSummary>> {
  if (!contentIds.length) return new Map();
  const rows = await db.select({
    contentId: schema.publications.contentId, platform: schema.publications.platform, status: schema.publications.status,
    scheduledAt: schema.publications.scheduledAt, publishedAt: schema.publications.publishedAt, settings: schema.publications.settings,
  }).from(schema.publications).where(inArray(schema.publications.contentId, contentIds));
  return summarizePublications(rows);
}
