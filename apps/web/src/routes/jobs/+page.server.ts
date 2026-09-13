import type { PageServerLoad } from "./$types";
import { db, schema } from "@mokusocial/database";
import { desc } from "drizzle-orm";

export const load: PageServerLoad = async () => {
  const jobs = await db
    .select()
    .from(schema.jobs)
    .orderBy(desc(schema.jobs.createdAt))
    .limit(50);

  return { jobs };
};
