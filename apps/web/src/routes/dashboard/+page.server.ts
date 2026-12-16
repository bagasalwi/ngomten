import type { PageServerLoad } from "./$types";
import { db, schema } from "@ngomten/database";
import { and, count, eq, inArray } from "drizzle-orm";
import { buildContentListQueries, listContents, quickCounts } from "$lib/server/content-list";
import { failedRenderContents, liveJobs, publishingGlance, renderTrend } from "$lib/server/dashboard";
import { requireWorkspace } from "$lib/server/workspace";
import { invitesForUser } from "$lib/server/members";
import { listSocialAccounts } from "$lib/server/social-accounts";
import { sourceDraftTopics } from "@ngomten/content-engine";
import { essentialProblems, publishingAvailable } from "$lib/server/system-status";

/** "5 topik hari ini": what two or more of the workspace's sources wrote about in the last 24 hours. */
const TODAY_TOPICS = { windowMs: 24 * 3_600_000, minSources: 2, limit: 5 };
const quiet = <T>(label: string, fallback: T) => (error: any): T => { console.warn(`[dashboard] ${label} failed:`, error?.message || error); return fallback; };

export const load: PageServerLoad = async ({ locals }) => {
  const { user, workspace, membership } = requireWorkspace(locals);
  const [library, edited, shortcuts, failedRenders, incompleteRows, publishing, jobs, trend, invites, topics, [{ inboxDrafts }], accounts, system] = await Promise.all([
    listContents({ workspaceId: workspace.id, limit: 6 }),
    // Lanjutkan: what was touched last, whoever touched it.
    listContents({ workspaceId: workspace.id, sort: "updated", limit: 1 }),
    quickCounts(workspace.id),
    failedRenderContents(workspace.id).catch(quiet("failed renders", 0)),
    // "Perlu dilengkapi": sample text, no headline or no caption yet (counted apart from finished drafts).
    buildContentListQueries({ workspaceId: workspace.id, kind: "incomplete" }).counts.catch(quiet("incomplete", [] as Array<{ total: number }>)),
    publishingGlance(workspace.id).catch(quiet("publishing", { waiting: [], waitingTotal: 0, trouble: [], troubleTotal: 0 })),
    liveJobs(workspace.id).catch(quiet("jobs", [])),
    renderTrend(workspace.id).catch(quiet("trend", [])),
    // Invites to other workspaces wait here until the account accepts or declines them.
    invitesForUser(user.id),
    sourceDraftTopics(workspace.id, new Date(), db, TODAY_TOPICS).catch(quiet("topics", [])),
    db.select({ inboxDrafts: count() }).from(schema.sourceMonitorItems)
      .innerJoin(schema.sourceMonitors, eq(schema.sourceMonitors.id, schema.sourceMonitorItems.monitorId))
      .where(and(eq(schema.sourceMonitors.workspaceId, workspace.id), eq(schema.sourceMonitorItems.status, "inbox"))),
    // Siapkan workspace (admins): is an Instagram or TikTok account connected yet?
    membership.role === "admin" ? listSocialAccounts(workspace.id).catch(quiet("accounts", [])) : [],
    // App Admins: the server problems worth a line on the dashboard (no tool is run here).
    user.role === "admin" ? essentialProblems().catch(quiet("system", null)) : null,
  ]);

  // Name each job after its content, so the queue reads "Render video · <judul>" instead of a bare type.
  const contentIds = [...new Set(jobs.map((job) => (job.payload as any)?.contentId).filter((id): id is string => typeof id === "string"))];
  const titles = contentIds.length
    ? await db.select({ id: schema.contents.id, title: schema.contents.title }).from(schema.contents)
      .where(and(eq(schema.contents.workspaceId, workspace.id), inArray(schema.contents.id, contentIds)))
    : [];
  const titleById = new Map(titles.map((row) => [row.id, row.title || "Konten tanpa judul"]));

  return {
    contents: library.contents,
    counts: library.counts,
    // Lanjutkan: only when it is not simply the newest content that heads "Konten terbaru" anyway.
    lastEdited: edited.contents[0] ?? null,
    todo: {
      failedRenders,
      incomplete: incompleteRows.reduce((sum, row) => sum + Number(row.total || 0), 0),
      readyToRender: library.counts.generated,
      readyToDownload: shortcuts.ready,
      postTrouble: publishing.troubleTotal,
    },
    publishing,
    // Siapkan workspace: the admin's first steps; the card goes when all are done (or hidden).
    setup: membership.role === "admin" ? {
      accountConnected: accounts.length > 0, hasContent: library.counts.all > 0,
      // Only offered where the publishing service is installed; AI only for App Admins (they set it).
      publishingAvailable: publishingAvailable(),
      aiReady: system ? system.aiReady : null,
    } : null,
    system: system ? { problems: system.problems } : null,
    workspaceId: workspace.id,
    trend: trend.map((week) => ({ start: week.start, count: week.count })),
    invites,
    // The lead headline of each topic; Bedah opens Draft sumber's dialog for it.
    topics: topics.map((topic) => ({
      label: topic.label, sources: topic.sources, articles: topic.articles, latestAt: topic.latestAt, leadId: topic.leadId,
      headline: topic.drafts.find((draft) => draft.id === topic.leadId)?.title || topic.drafts[0]?.title || "",
    })),
    inboxDrafts,
    jobs: jobs.map((job) => {
      const contentId = (job.payload as any)?.contentId as string | undefined;
      return { id: job.id, type: job.type, status: job.status, createdAt: job.createdAt, contentId: contentId && titleById.has(contentId) ? contentId : null, contentTitle: contentId ? titleById.get(contentId) ?? null : null };
    }),
  };
};
