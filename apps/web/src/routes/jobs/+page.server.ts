import type { PageServerLoad } from "./$types";
import { db, schema } from "@ngomten/database";
import { displayTitle } from "@ngomten/shared";
import { desc, inArray } from "drizzle-orm";
import { requireAppAdminPage } from "$lib/server/workspace";

/**
 * Antrean proses: the App Admin only (operations view of every workspace's jobs), each with the
 * content and workspace it works for. Workspace members follow their own renders on the content
 * pages and the dashboard.
 */
export const load: PageServerLoad = async ({ locals }) => {
  requireAppAdminPage(locals);
  const jobs = await db.select().from(schema.jobs).orderBy(desc(schema.jobs.createdAt)).limit(50);
  // A render names its output and a post its publication: the content is one step further.
  const named = (key: "contentId" | "outputId" | "publicationId") => [...new Set(jobs.map((job) => job.payload?.[key]).filter((id): id is string => typeof id === "string"))];
  const outputIds = named("outputId"), publicationIds = named("publicationId");
  const [outputs, publications] = await Promise.all([
    outputIds.length ? db.select({ id: schema.contentOutputs.id, contentId: schema.contentOutputs.contentId }).from(schema.contentOutputs).where(inArray(schema.contentOutputs.id, outputIds)) : [],
    publicationIds.length ? db.select({ id: schema.publications.id, contentId: schema.publications.contentId }).from(schema.publications).where(inArray(schema.publications.id, publicationIds)) : [],
  ]);
  const via = new Map([...outputs, ...publications].map((row) => [row.id, row.contentId]));
  const contentOf = (job: (typeof jobs)[number]): string | null => job.payload?.contentId ?? via.get(job.payload?.outputId) ?? via.get(job.payload?.publicationId) ?? null;
  const contentIds = [...new Set(jobs.map(contentOf).filter((id): id is string => id !== null))];
  const workspaceIds = [...new Set(jobs.map((job) => job.workspaceId).filter((id): id is string => id !== null))];
  const [contents, workspaces] = await Promise.all([
    contentIds.length ? db.select({ id: schema.contents.id, title: schema.contents.title, sourceType: schema.contents.sourceType, sourceUrl: schema.contents.sourceUrl, sourceExternalId: schema.contents.sourceExternalId }).from(schema.contents).where(inArray(schema.contents.id, contentIds)) : [],
    workspaceIds.length ? db.select({ id: schema.workspaces.id, name: schema.workspaces.name }).from(schema.workspaces).where(inArray(schema.workspaces.id, workspaceIds)) : [],
  ]);
  const titles = new Map(contents.map((content) => [content.id, displayTitle(content)])), names = new Map(workspaces.map((workspace) => [workspace.id, workspace.name]));
  return {
    jobs: jobs.map((job) => ({
      id: job.id, type: job.type, status: job.status, attempt: job.attempt, maxAttempt: job.maxAttempt, error: job.error, createdAt: job.createdAt, completedAt: job.completedAt,
      contentId: contentOf(job), title: titles.get(contentOf(job) ?? "") ?? null, workspace: names.get(job.workspaceId ?? "") ?? null,
      target: String(job.payload?.outputId ?? job.payload?.publicationId ?? ""),
    })),
  };
};
