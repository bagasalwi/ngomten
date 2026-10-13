/**
 * Persistence and scheduling for source monitors. The fetching/parsing rules live in
 * @mokusocial/source-adapters; the worker's poll job (apps/worker/src/source-monitor.ts)
 * combines both. Everything that touches the database goes through SourceMonitorStore so
 * tests can run against an in-memory store.
 */
import { db, schema } from "@mokusocial/database";
import { and, asc, eq, inArray, lt, ne, sql } from "drizzle-orm";
import { JobStatus, JobType } from "@mokusocial/shared";

export type SourceMonitor = typeof schema.sourceMonitors.$inferSelect;
export type SourceMonitorItemStatus = "seen" | "created" | "existing" | "skipped" | "failed";

export interface SourceMonitorItemRow {
  monitorId: string;
  itemKey: string;
  url?: string | null;
  title?: string | null;
  publishedAt?: Date | null;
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
  };
}

/** Per-monitor item counts for the /sources list. */
export async function sourceMonitorItemCounts(monitorIds: string[], database = db) {
  const counts = new Map<string, { created: number; failed: number; lastCreatedAt: Date | null }>();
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
    const entry = counts.get(row.monitorId) ?? { created: 0, failed: 0, lastCreatedAt: null };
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
  return monitors.map((monitor) => ({ ...monitor, counts: counts.get(monitor.id) ?? { created: 0, failed: 0, lastCreatedAt: null } }));
}

/** A monitor by id, only when it belongs to `workspaceId` (null otherwise, so callers answer 404). */
export async function getSourceMonitor(id: string, workspaceId: string, database = db) {
  const [monitor] = await database.select().from(schema.sourceMonitors)
    .where(and(eq(schema.sourceMonitors.id, id), eq(schema.sourceMonitors.workspaceId, workspaceId))).limit(1);
  return monitor ?? null;
}

/** Whether any workspace has an active monitor: the poll chain runs for all of them together. */
export async function nextPollForAllWorkspaces(now: Date, database = db) {
  const active = await database.select({ isActive: schema.sourceMonitors.isActive, nextCheckAt: schema.sourceMonitors.nextCheckAt })
    .from(schema.sourceMonitors).where(eq(schema.sourceMonitors.isActive, true));
  return nextPollAt(active, now);
}

export async function recentSourceMonitorItems(monitorId: string, limit = 10, database = db) {
  return database.select().from(schema.sourceMonitorItems)
    .where(and(eq(schema.sourceMonitorItems.monitorId, monitorId), ne(schema.sourceMonitorItems.status, "seen")))
    .orderBy(sql`${schema.sourceMonitorItems.createdAt} desc`).limit(limit);
}
