import type { PageServerLoad } from "./$types";
import { db, schema } from "@mokusocial/database";
import { desc, eq } from "drizzle-orm";

export const load: PageServerLoad = async () => {
  const contents = await db
    .select()
    .from(schema.contents)
    .orderBy(desc(schema.contents.createdAt))
    .limit(8);

  const outputs = await db.select().from(schema.contentOutputs);
  const publications = await db
    .select()
    .from(schema.publications)
    .orderBy(desc(schema.publications.createdAt))
    .limit(5);

  const jobs = await db
    .select()
    .from(schema.jobs)
    .orderBy(desc(schema.jobs.createdAt))
    .limit(5);

  const renderedCount = outputs.filter((o) => o.status === "rendered").length;
  const publishedCount = publications.filter((p) => p.status === "published").length;
  const pendingJobsCount = jobs.filter((j) => j.status === "pending" || j.status === "running").length;

  return {
    contents,
    stats: {
      totalContents: contents.length,
      renderedOutputs: renderedCount,
      publishedPosts: publishedCount,
      pendingJobs: pendingJobsCount,
    },
    recentPublications: publications,
    recentJobs: jobs,
  };
};
