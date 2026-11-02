import { db, schema } from "@mokusocial/database";
import { and, eq, inArray } from "drizzle-orm";
import { CONTENT_ORIGIN_KEY, SOURCE_POST_KEY, contentOriginFromMetadata } from "@mokusocial/shared/src/source-post";
import type { OriginInfo } from "$lib/output-readiness";

/** The content's origin for the readiness checks (content_metadata: content_origin, x_post). */
export async function originInfoFor(contentId: string): Promise<OriginInfo> {
  const rows = await db.select({ key: schema.contentMetadata.key, value: schema.contentMetadata.value, sourceName: schema.contentMetadata.sourceName, createdAt: schema.contentMetadata.createdAt })
    .from(schema.contentMetadata).where(and(eq(schema.contentMetadata.contentId, contentId), inArray(schema.contentMetadata.key, [CONTENT_ORIGIN_KEY, SOURCE_POST_KEY])));
  const origin = contentOriginFromMetadata(rows);
  return { origin: origin?.origin ?? null, confirmed: origin?.confirmed ?? false, fromPost: rows.some((row) => row.key === SOURCE_POST_KEY) };
}
