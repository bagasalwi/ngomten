import type { PageServerLoad } from "./$types";
import { db, schema } from "@mokusocial/database";
import { count, desc, eq, inArray } from "drizzle-orm";
import { listContents } from "$lib/server/content-list";

export const load: PageServerLoad = async () => {
  const [library, [{ renderedOutputs }], [{ activeJobs }], recentJobs] = await Promise.all([
    listContents({ limit: 6 }),
    db.select({ renderedOutputs: count() }).from(schema.contentOutputs).where(eq(schema.contentOutputs.status, "rendered")),
    db.select({ activeJobs: count() }).from(schema.jobs).where(inArray(schema.jobs.status, ["pending", "locked", "running"])),
    db.select().from(schema.jobs).orderBy(desc(schema.jobs.createdAt)).limit(5),
  ]);

  return {
    contents: library.contents,
    counts: library.counts,
    renderedOutputs,
    activeJobs,
    recentJobs,
  };
};
