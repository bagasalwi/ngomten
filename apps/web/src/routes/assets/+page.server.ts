import type { PageServerLoad } from "./$types";
import { db, schema } from "@mokusocial/database";
import { desc } from "drizzle-orm";

export const load: PageServerLoad = async () => {
  const assets = await db
    .select()
    .from(schema.mediaAssets)
    .orderBy(desc(schema.mediaAssets.createdAt))
    .limit(100);

  return { assets };
};
