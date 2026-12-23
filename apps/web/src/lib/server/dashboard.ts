import { db, schema } from "@ngomten/database";
import { and, count, desc, eq, gte, inArray, isNull, ne, sql } from "drizzle-orm";
import { JobType } from "@ngomten/shared";
import { appTimeZone, fromWallTime, toWallTime } from "@ngomten/shared/src/timezone";

const DAY = 86_400_000;
const RENDER_DONE = ["ready", "completed", "rendered"];
const POST_WAITING = ["pending", "scheduled", "queued", "publishing", "processing"];
const POST_TROUBLE = ["failed", "needs_action"];

/** The Monday (app time zone, WIB by default) of the week `date` falls in, as a UTC instant. */
export function weekStart(date: Date, timeZone = appTimeZone()): Date {
  const local = new Date(toWallTime(date, timeZone));
  const day = (local.getUTCDay() + 6) % 7;
  return new Date(fromWallTime(Date.UTC(local.getUTCFullYear(), local.getUTCMonth(), local.getUTCDate() - day), timeZone));
}

/** Renders finished per week (WIB, Monday first) over the last `weeks` weeks, oldest first; the last entry is this week. */
export function weeklyBuckets(finished: Date[], now = new Date(), weeks = 8): Array<{ start: Date; count: number }> {
  const thisWeek = weekStart(now).getTime();
  const buckets = Array.from({ length: weeks }, (_, index) => ({ start: new Date(thisWeek - (weeks - 1 - index) * 7 * DAY), count: 0 }));
  for (const at of finished) {
    const index = weeks - 1 - Math.round((thisWeek - weekStart(at).getTime()) / (7 * DAY));
    if (index >= 0 && index < weeks) buckets[index].count += 1;
  }
  return buckets;
}

/** Renders the workspace finished in the last `weeks` weeks, bucketed by week. */
export async function renderTrend(workspaceId: string, now = new Date(), weeks = 8) {
  const since = new Date(weekStart(now).getTime() - (weeks - 1) * 7 * DAY);
  const rows = await db.select({ completedAt: schema.renders.completedAt }).from(schema.renders)
    .innerJoin(schema.contentOutputs, eq(schema.contentOutputs.id, schema.renders.outputId))
    .innerJoin(schema.contents, eq(schema.contents.id, schema.contentOutputs.contentId))
    .where(and(eq(schema.contents.workspaceId, workspaceId), inArray(schema.renders.status, RENDER_DONE), gte(schema.renders.completedAt, since)))
    .limit(5000);
  return weeklyBuckets(rows.map((row) => row.completedAt).filter((at): at is Date => Boolean(at)), now, weeks);
}

/** Posts on their way (the next ones first) and the ones that need a look, for the dashboard. */
export async function publishingGlance(workspaceId: string, now = new Date()) {
  const rows = await db.select({
    id: schema.publications.id, postId: schema.publications.postId, platform: schema.publications.platform, status: schema.publications.status,
    scheduledAt: schema.publications.scheduledAt, error: schema.publications.error, updatedAt: schema.publications.updatedAt, caption: schema.socialPosts.caption,
  }).from(schema.publications)
    .innerJoin(schema.socialPosts, eq(schema.socialPosts.id, schema.publications.postId))
    .where(and(eq(schema.publications.workspaceId, workspaceId), inArray(sql`lower(${schema.publications.status})`, [...POST_WAITING, ...POST_TROUBLE]),
      // Trouble older than two weeks is history, not something to act on today.
      sql`(lower(${schema.publications.status}) in (${sql.join(POST_WAITING.map((status) => sql`${status}`), sql`, `)}) or ${schema.publications.updatedAt} >= ${new Date(now.getTime() - 14 * DAY)})`))
    .orderBy(desc(schema.publications.updatedAt)).limit(100);
  const view = (row: (typeof rows)[number]) => ({ id: row.id, postId: row.postId, platform: row.platform, status: row.status.toLowerCase(), scheduledAt: row.scheduledAt, error: row.error, caption: (row.caption || "").replace(/\s+/g, " ").trim().slice(0, 90) });
  const waiting = rows.filter((row) => POST_WAITING.includes(row.status.toLowerCase())).map(view)
    .sort((a, b) => (a.scheduledAt ? new Date(a.scheduledAt).getTime() : 0) - (b.scheduledAt ? new Date(b.scheduledAt).getTime() : 0));
  const trouble = rows.filter((row) => POST_TROUBLE.includes(row.status.toLowerCase())).map(view);
  return { waiting: waiting.slice(0, 5), waitingTotal: waiting.length, trouble: trouble.slice(0, 3), troubleTotal: trouble.length };
}

/** Background work that is running, waiting, or failed in the last day (finished jobs are not news). */
export async function liveJobs(workspaceId: string, now = new Date()) {
  const editorWork = and(eq(schema.jobs.workspaceId, workspaceId), ne(schema.jobs.type, JobType.SOURCE_MONITOR_POLL));
  const [active, failed] = await Promise.all([
    db.select().from(schema.jobs).where(and(editorWork, inArray(schema.jobs.status, ["pending", "locked", "running"]))).orderBy(desc(schema.jobs.createdAt)).limit(6),
    db.select().from(schema.jobs).where(and(editorWork, eq(schema.jobs.status, "failed"), gte(schema.jobs.createdAt, new Date(now.getTime() - DAY)))).orderBy(desc(schema.jobs.createdAt)).limit(4),
  ]);
  return [...active, ...failed].slice(0, 6);
}

/** Designs whose last render failed, counted per workspace (outside Tempat sampah and Arsip). */
export async function failedRenderContents(workspaceId: string): Promise<number> {
  const [row] = await db.select({ total: count() }).from(schema.contents)
    .where(and(eq(schema.contents.workspaceId, workspaceId), isNull(schema.contents.deletedAt), isNull(schema.contents.archivedAt),
      sql`exists (select 1 from ${schema.contentOutputs} o where o.content_id = ${schema.contents.id} and o.status collate utf8mb4_bin = 'failed')`));
  return row?.total ?? 0;
}
