import type { PageServerLoad } from "./$types";
import { db, schema } from "@mokusocial/database";
import { and, count, desc, eq, inArray, ne } from "drizzle-orm";
import { JobType } from "@mokusocial/shared";
import { listContents } from "$lib/server/content-list";

export const load: PageServerLoad = async () => {
  const [library, [{ renderedOutputs }], [{ activeJobs }], recentJobs] = await Promise.all([
    listContents({ limit: 6 }),
    db.select({ renderedOutputs: count() }).from(schema.contentOutputs).where(eq(schema.contentOutputs.status, "rendered")),
    // The always-pending source monitor poll is housekeeping, not editor work.
    db.select({ activeJobs: count() }).from(schema.jobs).where(and(inArray(schema.jobs.status, ["pending", "locked", "running"]), ne(schema.jobs.type, JobType.SOURCE_MONITOR_POLL))),
    db.select().from(schema.jobs).where(ne(schema.jobs.type, JobType.SOURCE_MONITOR_POLL)).orderBy(desc(schema.jobs.createdAt)).limit(5),
  ]);

  return {
    contents: library.contents,
    counts: library.counts,
    renderedOutputs,
    activeJobs,
    recentJobs,
  };
};
