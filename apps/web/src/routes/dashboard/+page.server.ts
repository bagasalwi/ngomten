import type { PageServerLoad } from "./$types";
import { db, schema } from "@mokusocial/database";
import { desc } from "drizzle-orm";
import { getWorkflowProgress } from "$lib/workflow";

export const load: PageServerLoad = async () => {
  const contents = await db
    .select()
    .from(schema.contents)
    .orderBy(desc(schema.contents.createdAt))
    .limit(8);

  const outputs = await db.select().from(schema.contentOutputs);
  const jobs = await db
    .select()
    .from(schema.jobs)
    .orderBy(desc(schema.jobs.createdAt))
    .limit(5);

  const renderedCount = outputs.filter((o) => o.status === "rendered").length;
  const generatedCount = contents.filter((content) => getWorkflowProgress(content, outputs.filter((output) => output.contentId === content.id)).stage === "generated").length;
  const pendingJobsCount = jobs.filter((j) => j.status === "pending" || j.status === "running").length;

  return {
    contents: contents.map((content) => ({
      ...content,
      stage: getWorkflowProgress(content, outputs.filter((output) => output.contentId === content.id)).stage,
    })),
    stats: {
      totalContents: contents.length,
      renderedOutputs: renderedCount,
      generatedContents: generatedCount,
      pendingJobs: pendingJobsCount,
    },
    recentJobs: jobs,
  };
};
