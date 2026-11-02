/**
 * Persistence and scheduling for source monitors. The fetching/parsing rules live in
 * @mokusocial/source-adapters; the worker's poll job (apps/worker/src/source-monitor.ts)
 * combines both. Everything that touches the database goes through SourceMonitorStore so
 * tests can run against an in-memory store.
 */
import { db, schema, pausedSourceMonitorWorkspaces } from "@mokusocial/database";
import { and, asc, eq, gte, inArray, isNull, lt, ne, or, sql } from "drizzle-orm";
import { groupDrafts } from "./source-drafts-group";
import { findDraftTopics, type TopicOptions } from "./source-drafts-topics";
import { JobStatus, JobType } from "@mokusocial/shared";

export type SourceMonitor = typeof schema.sourceMonitors.$inferSelect;
/** inbox: waiting in Draft sumber for a person to pick it; dismissed: set aside there. */
export type SourceMonitorItemStatus = "seen" | "inbox" | "dismissed" | "created" | "existing" | "skipped" | "failed";

export interface SourceMonitorItemRow {
  monitorId: string;
  itemKey: string;
  url?: string | null;
  title?: string | null;
  publishedAt?: Date | null;
  summary?: string | null;
  status: SourceMonitorItemStatus;
  contentId?: string | null;
  error?: string | null;
}

export interface PendingPollJob {
  id: string;
  scheduledAt: Date;
}

export interface SourceMonitorStore {
  listActiveMonitors(): Promise<SourceMonitor[]>;
  updateMonitor(id: string, patch: Partial<SourceMonitor>): Promise<void>;
  seenItemKeys(monitorId: string, keys: string[]): Promise<Set<string>>;
  recordItems(rows: SourceMonitorItemRow[]): Promise<void>;
  pendingPollJobs(): Promise<PendingPollJob[]>;
  insertPollJob(at: Date): Promise<void>;
  reschedulePollJob(id: string, at: Date): Promise<void>;
  removePollJobs(ids: string[]): Promise<void>;
  /** Housekeeping: completed poll jobs carry no information once they are old. */
  pruneCompletedPollJobs(before: Date): Promise<void>;
  /** Draft sumber housekeeping after a poll: old drafts set aside, same stories grouped. */
  tidyDrafts?(now: Date): Promise<void>;
  /** Workspaces whose "Sumber otomatis" switch is off: their monitors are not checked. */
  pausedWorkspaces?(): Promise<Set<string>>;
}

/** Seconds between poll runs when nothing is due sooner. */
export const POLL_INTERVAL_MS = 5 * 60_000;
/** Never schedule the next poll closer than this, so a failing monitor cannot busy-loop. */
export const MIN_POLL_GAP_MS = 30_000;
/** Bound one run; the next run is scheduled soon when more monitors are due. */
export const MONITORS_PER_RUN = 5;
/** Created content carries this prefix in contents.created_by. */
export const SOURCE_MONITOR_CREATOR_PREFIX = "srcmon:";

export function sourceMonitorCreator(monitorId: string): string {
  return `${SOURCE_MONITOR_CREATOR_PREFIX}${monitorId}`;
}

export function isSourceMonitorCreator(createdBy: string | null | undefined): boolean {
  return typeof createdBy === "string" && createdBy.startsWith(SOURCE_MONITOR_CREATOR_PREFIX);
}

export function isMonitorDue(monitor: Pick<SourceMonitor, "isActive" | "nextCheckAt">, now: Date): boolean {
  return monitor.isActive && (!monitor.nextCheckAt || monitor.nextCheckAt.getTime() <= now.getTime());
}

export function selectDueMonitors<T extends Pick<SourceMonitor, "isActive" | "nextCheckAt">>(monitors: T[], now: Date, limit = MONITORS_PER_RUN): T[] {
  return monitors
    .filter((monitor) => isMonitorDue(monitor, now))
    .sort((a, b) => (a.nextCheckAt?.getTime() ?? 0) - (b.nextCheckAt?.getTime() ?? 0))
    .slice(0, limit);
}

/** When the next poll should run, or null when no monitor is active (the chain stops). */
export function nextPollAt(monitors: Array<Pick<SourceMonitor, "isActive" | "nextCheckAt">>, now: Date): Date | null {
  const active = monitors.filter((monitor) => monitor.isActive);
  if (!active.length) return null;
  const earliest = Math.min(...active.map((monitor) => monitor.nextCheckAt?.getTime() ?? now.getTime()));
  const at = Math.min(Math.max(earliest, now.getTime() + MIN_POLL_GAP_MS), now.getTime() + POLL_INTERVAL_MS);
  return new Date(at);
}

export interface PollJobPlan {
  insert: boolean;
  advance?: { id: string; at: Date };
  remove: string[];
}

/** Keep exactly one pending poll job, scheduled no later than `desiredAt`. */
export function planPollJobs(pending: PendingPollJob[], desiredAt: Date): PollJobPlan {
  if (!pending.length) return { insert: true, remove: [] };
  const [keep, ...extra] = [...pending].sort((a, b) => a.scheduledAt.getTime() - b.scheduledAt.getTime());
  return {
    insert: false,
    ...(keep.scheduledAt.getTime() > desiredAt.getTime() ? { advance: { id: keep.id, at: desiredAt } } : {}),
    remove: extra.map((job) => job.id),
  };
}

export async function ensureSourceMonitorPoll(store: SourceMonitorStore, desiredAt: Date): Promise<PollJobPlan> {
  const plan = planPollJobs(await store.pendingPollJobs(), desiredAt);
  if (plan.insert) await store.insertPollJob(desiredAt);
  if (plan.advance) await store.reschedulePollJob(plan.advance.id, plan.advance.at);
  if (plan.remove.length) await store.removePollJobs(plan.remove);
  return plan;
}

function isDuplicate(error: any): boolean {
  return error?.code === "ER_DUP_ENTRY" || error?.cause?.code === "ER_DUP_ENTRY";
}

export function createSourceMonitorStore(database = db): SourceMonitorStore {
  return {
    async listActiveMonitors() {
      return database.select().from(schema.sourceMonitors).where(eq(schema.sourceMonitors.isActive, true));
    },
    async updateMonitor(id, patch) {
      await database.update(schema.sourceMonitors).set({ ...patch, updatedAt: new Date() }).where(eq(schema.sourceMonitors.id, id));
    },
    async seenItemKeys(monitorId, keys) {
      if (!keys.length) return new Set();
      const rows = await database.select({ itemKey: schema.sourceMonitorItems.itemKey }).from(schema.sourceMonitorItems)
        .where(and(eq(schema.sourceMonitorItems.monitorId, monitorId), inArray(schema.sourceMonitorItems.itemKey, keys)));
      return new Set(rows.map((row) => row.itemKey));
    },
    async recordItems(rows) {
      for (const row of rows) {
        await database.insert(schema.sourceMonitorItems).values({
          id: `smi_${crypto.randomUUID()}`,
          monitorId: row.monitorId,
          itemKey: row.itemKey,
          url: row.url ?? null,
          title: row.title ? row.title.slice(0, 512) : null,
          publishedAt: row.publishedAt ?? null,
          summary: row.summary ? row.summary.slice(0, 4000) : null,
          status: row.status,
          contentId: row.contentId ?? null,
          error: row.error ? row.error.slice(0, 2000) : null,
          createdAt: new Date(),
        }).catch((error) => { if (!isDuplicate(error)) throw error; });
      }
    },
    async pendingPollJobs() {
      return database.select({ id: schema.jobs.id, scheduledAt: schema.jobs.scheduledAt }).from(schema.jobs)
        .where(and(eq(schema.jobs.type, JobType.SOURCE_MONITOR_POLL), eq(schema.jobs.status, JobStatus.PENDING)));
    },
    async insertPollJob(at) {
      await database.insert(schema.jobs).values({
        id: `job_${Date.now()}_${Math.random().toString(36).slice(2, 6)}`,
        type: JobType.SOURCE_MONITOR_POLL,
        status: JobStatus.PENDING,
        payload: {},
        attempt: 0,
        // Per-monitor errors are caught inside the job; retries only cover database hiccups.
        maxAttempt: 3,
        scheduledAt: at,
        createdAt: new Date(),
      });
    },
    async reschedulePollJob(id, at) {
      await database.update(schema.jobs).set({ scheduledAt: at })
        .where(and(eq(schema.jobs.id, id), eq(schema.jobs.status, JobStatus.PENDING)));
    },
    async removePollJobs(ids) {
      if (!ids.length) return;
      await database.delete(schema.jobs)
        .where(and(inArray(schema.jobs.id, ids), eq(schema.jobs.status, JobStatus.PENDING), eq(schema.jobs.type, JobType.SOURCE_MONITOR_POLL)));
    },
    async pruneCompletedPollJobs(before) {
      await database.delete(schema.jobs).where(and(
        eq(schema.jobs.type, JobType.SOURCE_MONITOR_POLL),
        eq(schema.jobs.status, JobStatus.COMPLETED),
        lt(schema.jobs.createdAt, before),
      ));
    },
    // The "Sumber otomatis" switch per workspace (app_settings): off means none of its monitors run.
    pausedWorkspaces: () => pausedSourceMonitorWorkspaces(),
    async tidyDrafts(now) {
      const workspaces = await database.selectDistinct({ id: schema.sourceMonitors.workspaceId }).from(schema.sourceMonitors);
      for (const { id } of workspaces) await tidySourceDrafts(id, now, database);
    },
  };
}

/** Per-monitor item counts for the /sources list. */
export async function sourceMonitorItemCounts(monitorIds: string[], database = db) {
  const counts = new Map<string, { created: number; failed: number; inbox: number; lastCreatedAt: Date | null }>();
  if (!monitorIds.length) return counts;
  const rows = await database.select({
    monitorId: schema.sourceMonitorItems.monitorId,
    status: schema.sourceMonitorItems.status,
    total: sql<number>`count(*)`.mapWith(Number),
    latest: sql<string | null>`max(${schema.sourceMonitorItems.createdAt})`,
  }).from(schema.sourceMonitorItems)
    .where(and(inArray(schema.sourceMonitorItems.monitorId, monitorIds), ne(schema.sourceMonitorItems.status, "seen")))
    .groupBy(schema.sourceMonitorItems.monitorId, schema.sourceMonitorItems.status);
  for (const row of rows) {
    const entry = counts.get(row.monitorId) ?? { created: 0, failed: 0, inbox: 0, lastCreatedAt: null };
    if (row.status === "inbox") entry.inbox += row.total;
    if (row.status === "created") {
      entry.created += row.total;
      entry.lastCreatedAt = row.latest ? new Date(row.latest) : null;
    }
    if (row.status === "failed") entry.failed += row.total;
    counts.set(row.monitorId, entry);
  }
  return counts;
}

/** One workspace's monitors with their item counts. */
export async function listSourceMonitors(workspaceId: string, database = db) {
  const monitors = await database.select().from(schema.sourceMonitors)
    .where(eq(schema.sourceMonitors.workspaceId, workspaceId)).orderBy(asc(schema.sourceMonitors.createdAt));
  const counts = await sourceMonitorItemCounts(monitors.map((monitor) => monitor.id), database);
  return monitors.map((monitor) => ({ ...monitor, counts: counts.get(monitor.id) ?? { created: 0, failed: 0, inbox: 0, lastCreatedAt: null } }));
}

/** A monitor by id, only when it belongs to `workspaceId` (null otherwise, so callers answer 404). */
export async function getSourceMonitor(id: string, workspaceId: string, database = db) {
  const [monitor] = await database.select().from(schema.sourceMonitors)
    .where(and(eq(schema.sourceMonitors.id, id), eq(schema.sourceMonitors.workspaceId, workspaceId))).limit(1);
  return monitor ?? null;
}

/** Whether any workspace has an active monitor: the poll chain runs for all of them together. */
export async function nextPollForAllWorkspaces(now: Date, database = db) {
  const active = await database.select({ workspaceId: schema.sourceMonitors.workspaceId, isActive: schema.sourceMonitors.isActive, nextCheckAt: schema.sourceMonitors.nextCheckAt })
    .from(schema.sourceMonitors).where(eq(schema.sourceMonitors.isActive, true));
  // Workspaces with "Sumber otomatis" switched off need no poll.
  const paused = await pausedSourceMonitorWorkspaces().catch(() => new Set<string>());
  return nextPollAt(active.filter((monitor) => !paused.has(monitor.workspaceId)), now);
}

export async function recentSourceMonitorItems(monitorId: string, limit = 10, database = db) {
  return database.select().from(schema.sourceMonitorItems)
    .where(and(eq(schema.sourceMonitorItems.monitorId, monitorId), ne(schema.sourceMonitorItems.status, "seen")))
    .orderBy(sql`${schema.sourceMonitorItems.createdAt} desc`).limit(limit);
}

// ---------------------------------------------------------------------------------------------
// Draft sumber: feed items waiting for a person to turn them into content (or set them aside).

export type SourceDraftStatus = "inbox" | "dismissed" | "created";

export interface SourceDraftQuery { status?: SourceDraftStatus; monitorId?: string; q?: string; limit?: number; offset?: number }

/** One workspace's Draft sumber, newest first, with the source each came from. */
export async function listSourceDrafts(workspaceId: string, query: SourceDraftQuery = {}, database = db) {
  const status = query.status ?? "inbox";
  const filters = [
    eq(schema.sourceMonitors.workspaceId, workspaceId),
    // A story from several sites shows once, under its first draft (duplicate_of).
    isNull(schema.sourceMonitorItems.duplicateOf),
    status === "created" ? inArray(schema.sourceMonitorItems.status, ["created", "existing"]) : eq(schema.sourceMonitorItems.status, status),
    ...(query.monitorId ? [eq(schema.sourceMonitorItems.monitorId, query.monitorId)] : []),
    ...(query.q?.trim() ? [sql`lower(${schema.sourceMonitorItems.title}) like ${`%${query.q.trim().toLowerCase().replace(/[\\%_]/g, (c) => `\\${c}`)}%`}`] : []),
  ];
  const where = and(...filters);
  const limit = Math.min(Math.max(query.limit ?? 50, 1), 100);
  const rows = await database.select({
    id: schema.sourceMonitorItems.id, monitorId: schema.sourceMonitorItems.monitorId, url: schema.sourceMonitorItems.url,
    title: schema.sourceMonitorItems.title, summary: schema.sourceMonitorItems.summary, publishedAt: schema.sourceMonitorItems.publishedAt,
    status: schema.sourceMonitorItems.status, contentId: schema.sourceMonitorItems.contentId, createdAt: schema.sourceMonitorItems.createdAt,
    source: schema.sourceMonitors.label, kind: schema.sourceMonitors.kind,
  }).from(schema.sourceMonitorItems)
    .innerJoin(schema.sourceMonitors, eq(schema.sourceMonitors.id, schema.sourceMonitorItems.monitorId))
    .where(where)
    .orderBy(sql`coalesce(${schema.sourceMonitorItems.publishedAt}, ${schema.sourceMonitorItems.createdAt}) desc`)
    .limit(limit).offset(Math.max(query.offset ?? 0, 0));
  const [{ total }] = await database.select({ total: sql<number>`count(*)`.mapWith(Number) }).from(schema.sourceMonitorItems)
    .innerJoin(schema.sourceMonitors, eq(schema.sourceMonitors.id, schema.sourceMonitorItems.monitorId)).where(where);
  const others = await sourceDraftDuplicates(rows.map((row) => row.id), database);
  return { items: rows.map((row) => ({ ...row, others: others.filter((other) => other.duplicateOf === row.id) })), total };
}

/** The other sites' drafts of these stories (shown under the first draft, and credited as sources). */
export async function sourceDraftDuplicates(ids: string[], database = db) {
  if (!ids.length) return [];
  return database.select({
    id: schema.sourceMonitorItems.id, duplicateOf: schema.sourceMonitorItems.duplicateOf, url: schema.sourceMonitorItems.url,
    title: schema.sourceMonitorItems.title, publishedAt: schema.sourceMonitorItems.publishedAt, source: schema.sourceMonitors.label,
  }).from(schema.sourceMonitorItems)
    .innerJoin(schema.sourceMonitors, eq(schema.sourceMonitors.id, schema.sourceMonitorItems.monitorId))
    .where(inArray(schema.sourceMonitorItems.duplicateOf, ids))
    .orderBy(asc(schema.sourceMonitorItems.publishedAt));
}

export const DRAFT_MAX_AGE_MS = 3 * 24 * 3_600_000;

/**
 * Draft sumber housekeeping for one workspace: drafts older than three days are set aside (the news
 * has passed), and the remaining ones are grouped by story (groupDrafts). Only changed rows are written.
 */
export async function tidySourceDrafts(workspaceId: string, now = new Date(), database = db) {
  const rows = await database.select({
    id: schema.sourceMonitorItems.id, title: schema.sourceMonitorItems.title, publishedAt: schema.sourceMonitorItems.publishedAt,
    createdAt: schema.sourceMonitorItems.createdAt, duplicateOf: schema.sourceMonitorItems.duplicateOf,
  }).from(schema.sourceMonitorItems)
    .innerJoin(schema.sourceMonitors, eq(schema.sourceMonitors.id, schema.sourceMonitorItems.monitorId))
    .where(and(eq(schema.sourceMonitors.workspaceId, workspaceId), eq(schema.sourceMonitorItems.status, "inbox")));
  const at = (row: (typeof rows)[number]) => row.publishedAt ?? row.createdAt;
  const old = rows.filter((row) => now.getTime() - at(row).getTime() > DRAFT_MAX_AGE_MS);
  if (old.length) {
    await database.update(schema.sourceMonitorItems).set({ status: "dismissed", error: "Otomatis diabaikan: lebih dari 3 hari di Draft sumber." })
      .where(inArray(schema.sourceMonitorItems.id, old.map((row) => row.id)));
  }
  const fresh = rows.filter((row) => !old.includes(row));
  const groups = groupDrafts(fresh.map((row) => ({ id: row.id, title: row.title, at: at(row), duplicateOf: row.duplicateOf })));
  for (const row of fresh) {
    const lead = groups.get(row.id) ?? null;
    if (lead !== row.duplicateOf) await database.update(schema.sourceMonitorItems).set({ duplicateOf: lead }).where(eq(schema.sourceMonitorItems.id, row.id));
  }
  return { dismissed: old.length };
}

/**
 * "Topik ramai": subjects three or more of the workspace's sources wrote about in the last 48 hours
 * (findDraftTopics), from its drafts of the last two weeks (any status; older ones are the baseline).
 */
export async function sourceDraftTopics(workspaceId: string, now = new Date(), database = db, options: Omit<TopicOptions, "now"> = {}) {
  const since = new Date(now.getTime() - 14 * 24 * 3_600_000);
  const rows = await database.select({
    id: schema.sourceMonitorItems.id, monitorId: schema.sourceMonitorItems.monitorId, source: schema.sourceMonitors.label,
    title: schema.sourceMonitorItems.title, url: schema.sourceMonitorItems.url, status: schema.sourceMonitorItems.status,
    duplicateOf: schema.sourceMonitorItems.duplicateOf, publishedAt: schema.sourceMonitorItems.publishedAt, createdAt: schema.sourceMonitorItems.createdAt,
  }).from(schema.sourceMonitorItems)
    .innerJoin(schema.sourceMonitors, eq(schema.sourceMonitors.id, schema.sourceMonitorItems.monitorId))
    .where(and(eq(schema.sourceMonitors.workspaceId, workspaceId), or(gte(schema.sourceMonitorItems.publishedAt, since), gte(schema.sourceMonitorItems.createdAt, since))));
  return findDraftTopics(rows.map(({ publishedAt, createdAt, ...row }) => ({ ...row, at: publishedAt ?? createdAt })).filter((row) => row.at >= since), { ...options, now });
}

/** Draft sumber items by id, only those of `workspaceId`, with their source monitor. */
export async function sourceDraftsInWorkspace(ids: string[], workspaceId: string, database = db) {
  if (!ids.length) return [];
  return database.select({ item: schema.sourceMonitorItems, monitor: schema.sourceMonitors }).from(schema.sourceMonitorItems)
    .innerJoin(schema.sourceMonitors, eq(schema.sourceMonitors.id, schema.sourceMonitorItems.monitorId))
    .where(and(inArray(schema.sourceMonitorItems.id, ids), eq(schema.sourceMonitors.workspaceId, workspaceId)));
}

/** Set Draft sumber items aside, or back to the inbox (only items that are not content yet). */
export async function setSourceDraftStatus(ids: string[], workspaceId: string, status: "inbox" | "dismissed", database = db) {
  const owned = (await sourceDraftsInWorkspace(ids, workspaceId, database)).filter(({ item }) => item.status === "inbox" || item.status === "dismissed");
  if (!owned.length) return 0;
  const ids2 = owned.map(({ item }) => item.id);
  await database.update(schema.sourceMonitorItems).set({ status }).where(inArray(schema.sourceMonitorItems.id, ids2));
  // The other sites' drafts of the same stories follow.
  await database.update(schema.sourceMonitorItems).set({ status })
    .where(and(inArray(schema.sourceMonitorItems.duplicateOf, ids2), inArray(schema.sourceMonitorItems.status, ["inbox", "dismissed"])));
  return owned.length;
}

/** A Draft sumber item became content. */
export async function markSourceDraftCreated(id: string, contentId: string, database = db) {
  await database.update(schema.sourceMonitorItems).set({ status: "created", contentId, error: null }).where(eq(schema.sourceMonitorItems.id, id));
  await database.update(schema.sourceMonitorItems).set({ status: "created", contentId, error: null })
    .where(and(eq(schema.sourceMonitorItems.duplicateOf, id), inArray(schema.sourceMonitorItems.status, ["inbox", "dismissed"])));
}
