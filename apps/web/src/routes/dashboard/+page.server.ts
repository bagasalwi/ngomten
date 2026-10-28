import type { PageServerLoad } from "./$types";
import { db, schema } from "@mokusocial/database";
import { and, count, desc, eq, inArray, ne } from "drizzle-orm";
import { JobType } from "@mokusocial/shared";
import { listContents } from "$lib/server/content-list";
import { requireWorkspace } from "$lib/server/workspace";
import { invitesForUser } from "$lib/server/members";

export const load: PageServerLoad = async ({ locals, cookies }) => {
  const { user, workspace, membership } = requireWorkspace(locals);
  const [library, [{ renderedOutputs }], [{ activeJobs }], recentJobs, invites] = await Promise.all([
    listContents({ workspaceId: workspace.id, limit: 6 }),
    db.select({ renderedOutputs: count() }).from(schema.contentOutputs)
      .innerJoin(schema.contents, eq(schema.contents.id, schema.contentOutputs.contentId))
      .where(and(eq(schema.contents.workspaceId, workspace.id), eq(schema.contentOutputs.status, "rendered"))),
    // The always-pending source monitor poll is housekeeping, not editor work (and has no workspace).
    db.select({ activeJobs: count() }).from(schema.jobs).where(and(eq(schema.jobs.workspaceId, workspace.id), inArray(schema.jobs.status, ["pending", "locked", "running"]), ne(schema.jobs.type, JobType.SOURCE_MONITOR_POLL))),
    db.select().from(schema.jobs).where(and(eq(schema.jobs.workspaceId, workspace.id), ne(schema.jobs.type, JobType.SOURCE_MONITOR_POLL))).orderBy(desc(schema.jobs.createdAt)).limit(5),
    // Invites to other workspaces wait here until the account accepts or declines them.
    invitesForUser(user.id),
  ]);

  // Name each job after its content, so the queue reads "Render video · <judul>" instead of a bare type.
  const contentIds = [...new Set(recentJobs.map((job) => (job.payload as any)?.contentId).filter((id): id is string => typeof id === "string"))];
  const titles = contentIds.length
    ? await db.select({ id: schema.contents.id, title: schema.contents.title }).from(schema.contents)
      .where(and(eq(schema.contents.workspaceId, workspace.id), inArray(schema.contents.id, contentIds)))
    : [];
  const titleById = new Map(titles.map((row) => [row.id, row.title]));

  return {
    // Easy-mode users (creators by default) start link and upload shortcuts in easy create.
    contents: library.contents,
    counts: library.counts,
    renderedOutputs,
    activeJobs,
    invites,
    recentJobs: recentJobs.map((job) => {
      const contentId = (job.payload as any)?.contentId as string | undefined;
      return { id: job.id, type: job.type, status: job.status, createdAt: job.createdAt, contentId: contentId && titleById.has(contentId) ? contentId : null, contentTitle: contentId ? titleById.get(contentId) ?? null : null };
    }),
  };
};
