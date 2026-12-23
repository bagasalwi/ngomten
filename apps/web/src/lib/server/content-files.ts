import { db, schema } from "@ngomten/database";
import { asc, desc, eq, sql } from "drizzle-orm";

/**
 * A content's files as the editors get them: what it was made from and its renders, newest first,
 * the frames of its video after them. Frames are made seconds after the video they come from; by
 * time alone they would stand before the post's own pictures, in every picker and as the picture a
 * new design is shown with.
 */
export const contentFilesQuery = (contentId: string) => db.select().from(schema.mediaAssets)
  .where(eq(schema.mediaAssets.contentId, contentId))
  .orderBy(asc(sql`${schema.mediaAssets.role} = 'frame'`), desc(schema.mediaAssets.createdAt));
