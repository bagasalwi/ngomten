import type { PageServerLoad } from "./$types";
import { db, schema } from "@mokusocial/database";
import { desc } from "drizzle-orm";

export const load: PageServerLoad = async () => {
  const publications = await db
    .select()
    .from(schema.publications)
    .orderBy(desc(schema.publications.createdAt));

  return { publications };
};
