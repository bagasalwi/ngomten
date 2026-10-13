import type { PageServerLoad } from "./$types";
import { db, schema } from "@mokusocial/database";
import { and, count, desc, eq, inArray, ne } from "drizzle-orm";
import { JobType } from "@mokusocial/shared";
import { listContents } from "$lib/server/content-list";
import { requireWorkspace } from "$lib/server/workspace";

export const load: PageServerLoad = async ({ locals }) => {
  const { workspace } = requireWorkspace(locals);
  const [library, [{ renderedOutputs }], [{ activeJobs }], recentJobs] = await Promise.all([
    listContents({ workspaceId: workspace.id, limit: 6 }),
    db.select({ renderedOutputs: count() }).from(schema.contentOutputs)
      .innerJoin(schema.contents, eq(schema.contents.id, schema.contentOutputs.contentId))
      .where(and(eq(schema.contents.workspaceId, workspace.id), eq(schema.contentOutputs.status, "rendered"))),
    // The always-pending source monitor poll is housekeeping, not editor work (and has no workspace).
    db.select({ activeJobs: count() }).from(schema.jobs).where(and(eq(schema.jobs.workspaceId, workspace.id), inArray(schema.jobs.status, ["pending", "locked", "running"]), ne(schema.jobs.type, JobType.SOURCE_MONITOR_POLL))),
    db.select().from(schema.jobs).where(and(eq(schema.jobs.workspaceId, workspace.id), ne(schema.jobs.type, JobType.SOURCE_MONITOR_POLL))).orderBy(desc(schema.jobs.createdAt)).limit(5),
  ]);

  return {
    contents: library.contents,
    counts: library.counts,
    renderedOutputs,
    activeJobs,
    recentJobs,
  };
};
