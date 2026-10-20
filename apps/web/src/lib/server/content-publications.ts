import { db, schema } from "@mokusocial/database";
import { inArray } from "drizzle-orm";

/** Where a content stands on social media, for the content list's Publikasi column. */
export interface PublicationSummary {
  /** Posts that went live, and the latest time one did. */
  published: number;
  lastPublishedAt: string | null;
  /** Posts waiting for their time, and the next one. */
  scheduled: number;
  nextScheduledAt: string | null;
  failed: number;
  platforms: string[];
}

const PUBLISHED = new Set(["published", "success", "posted"]);
const WAITING = new Set(["pending", "scheduled", "queued", "publishing", "processing"]);
const FAILED = new Set(["failed", "error", "needs_action"]);
const iso = (value: Date | null) => (value ? new Date(value).toISOString() : null);

export function summarizePublications(rows: Array<{ contentId: string | null; platform: string; status: string; scheduledAt: Date | null; publishedAt: Date | null }>): Map<string, PublicationSummary> {
  const result = new Map<string, PublicationSummary>();
  for (const row of rows) {
    if (!row.contentId) continue;
    const summary = result.get(row.contentId) ?? { published: 0, lastPublishedAt: null, scheduled: 0, nextScheduledAt: null, failed: 0, platforms: [] };
    const status = row.status.toLowerCase();
    if (PUBLISHED.has(status)) {
      summary.published++;
      const at = iso(row.publishedAt);
      if (at && (!summary.lastPublishedAt || at > summary.lastPublishedAt)) summary.lastPublishedAt = at;
      if (!summary.platforms.includes(row.platform)) summary.platforms.push(row.platform);
    } else if (WAITING.has(status)) {
      summary.scheduled++;
      const at = iso(row.scheduledAt);
      if (at && (!summary.nextScheduledAt || at < summary.nextScheduledAt)) summary.nextScheduledAt = at;
    } else if (FAILED.has(status)) summary.failed++;
    result.set(row.contentId, summary);
  }
  return result;
}

export async function contentPublications(contentIds: string[]): Promise<Map<string, PublicationSummary>> {
  if (!contentIds.length) return new Map();
  const rows = await db.select({
    contentId: schema.publications.contentId, platform: schema.publications.platform, status: schema.publications.status,
    scheduledAt: schema.publications.scheduledAt, publishedAt: schema.publications.publishedAt,
  }).from(schema.publications).where(inArray(schema.publications.contentId, contentIds));
  return summarizePublications(rows);
}
