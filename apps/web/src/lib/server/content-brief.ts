import { db, schema } from "@mokusocial/database";
import { eq } from "drizzle-orm";
import { jsonObject } from "@mokusocial/publishing";

/** The content's Bedah brief (content_briefs), or null; JSON columns can come back as strings. */
export async function loadContentBrief(contentId: string) {
  const [row] = await db.select().from(schema.contentBriefs).where(eq(schema.contentBriefs.contentId, contentId)).limit(1);
  return row ? { id: row.id, status: row.status, sourceUrl: row.sourceUrl, siteName: row.siteName, error: row.error, updatedAt: row.updatedAt, data: row.data ? jsonObject(row.data) : null } : null;
}
