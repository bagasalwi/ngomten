/**
 * `source-monitor.poll`: a self-rescheduling job that checks due source monitors, creates
 * Draft content for new items and keeps exactly one pending poll job while any monitor is active.
 */
import { spawn } from "node:child_process";
import {
  contentEngine,
  createSourceMonitorStore,
  ensureSourceMonitorPoll,
  nextPollAt,
  selectDueMonitors,
  sourceMonitorCreator,
  type SourceMonitor,
  type SourceMonitorItemRow,
  type SourceMonitorStore,
} from "@mokusocial/content-engine";
import {
  fetchMonitorItems,
  isTiktokMonitoringEnabled,
  itemToContentRequest,
  normalizeIntervalMinutes,
  planMonitorRun,
  type ContentRequest,
  type FeedItem,
  type MonitorFetchResult,
} from "@mokusocial/source-adapters";
import { ytDlpPath } from "@mokusocial/media-processing";

export interface SourceMonitorPollDeps {
  store: SourceMonitorStore;
  fetchItems(monitor: SourceMonitor): Promise<MonitorFetchResult>;
  createContent(request: ContentRequest & { createdBy: string }): Promise<{ content: { id: string }; created: boolean }>;
  now(): Date;
}

export interface MonitorCheckResult {
  monitorId: string;
  created: number;
  existing: number;
  skipped: number;
  failed: number;
  seen: number;
  error?: string;
}

const COMPLETED_POLL_RETENTION_MS = 15 * 60_000;

function message(error: unknown): string {
  return (error instanceof Error ? error.message : String(error)).slice(0, 1000) || "Gagal memeriksa sumber.";
}

function itemRow(monitorId: string, item: FeedItem, status: SourceMonitorItemRow["status"], extra: Partial<SourceMonitorItemRow> = {}): SourceMonitorItemRow {
  return { monitorId, itemKey: item.key, url: item.url ?? null, title: item.title, publishedAt: item.publishedAt ?? null, status, ...extra };
}

export async function checkSourceMonitor(monitor: SourceMonitor, deps: SourceMonitorPollDeps): Promise<MonitorCheckResult> {
  const now = deps.now();
  const result: MonitorCheckResult = { monitorId: monitor.id, created: 0, existing: 0, skipped: 0, failed: 0, seen: 0 };
  const nextCheckAt = new Date(now.getTime() + normalizeIntervalMinutes(monitor.intervalMinutes) * 60_000);
  try {
    const fetched = await deps.fetchItems(monitor);
    const options = { ...(monitor.options || {}), ...(fetched.optionsPatch || {}) };
    const seenKeys = await deps.store.seenItemKeys(monitor.id, fetched.items.map((item) => item.key));
    const plan = planMonitorRun({ ...monitor, options }, fetched.items, seenKeys);
    const rows: SourceMonitorItemRow[] = [];
    const errors: string[] = [];

    for (const item of plan.candidates) {
      if (result.created >= plan.limit) {
        rows.push(itemRow(monitor.id, item, "skipped"));
        result.skipped++;
        continue;
      }
      try {
        const request = itemToContentRequest(monitor.kind, item, options);
        const created = await deps.createContent({ ...request, createdBy: sourceMonitorCreator(monitor.id) });
        rows.push(itemRow(monitor.id, item, created.created ? "created" : "existing", { contentId: created.content.id }));
        if (created.created) result.created++;
        else result.existing++;
      } catch (error) {
        rows.push(itemRow(monitor.id, item, "failed", { error: message(error) }));
        errors.push(message(error));
        result.failed++;
      }
    }
    for (const item of plan.seen) rows.push(itemRow(monitor.id, item, "seen"));
    result.seen = plan.seen.length;

    await deps.store.recordItems(rows);
    if (errors.length) result.error = `${errors.length} item gagal dibuat: ${errors[0]}`;
    await deps.store.updateMonitor(monitor.id, {
      lastCheckedAt: now,
      nextCheckAt,
      lastSeenAt: plan.lastSeenAt,
      lastError: result.error ?? null,
      ...(plan.initializes ? { initializedAt: now } : {}),
      ...(fetched.optionsPatch ? { options } : {}),
    });
  } catch (error) {
    result.error = message(error);
    await deps.store.updateMonitor(monitor.id, { lastCheckedAt: now, nextCheckAt, lastError: result.error });
  }
  return result;
}

export async function runSourceMonitorPoll(deps: SourceMonitorPollDeps): Promise<{ results: MonitorCheckResult[]; nextPollAt: Date | null }> {
  const startedAt = deps.now();
  const results: MonitorCheckResult[] = [];
  let next: Date | null = null;
  try {
    const due = selectDueMonitors(await deps.store.listActiveMonitors(), startedAt);
    for (const monitor of due) {
      const checked = await checkSourceMonitor(monitor, deps);
      results.push(checked);
      console.log(`[SourceMonitor] ${monitor.kind} ${monitor.label}: ${checked.created} baru, ${checked.existing} sudah ada, ${checked.skipped} dilewati, ${checked.seen} ditandai${checked.error ? `, error: ${checked.error}` : ""}`);
    }
  } finally {
    // Always reschedule from the stored state, so edits made during the run are respected.
    next = nextPollAt(await deps.store.listActiveMonitors(), deps.now());
    if (next) await ensureSourceMonitorPoll(deps.store, next);
    await deps.store.pruneCompletedPollJobs(new Date(startedAt.getTime() - COMPLETED_POLL_RETENTION_MS));
  }
  return { results, nextPollAt: next };
}

/** Called once when the worker starts: resumes the poll chain if monitors exist. */
export async function bootstrapSourceMonitorPoll(store: SourceMonitorStore = createSourceMonitorStore(), now = new Date()): Promise<Date | null> {
  const next = nextPollAt(await store.listActiveMonitors(), now);
  if (next) await ensureSourceMonitorPoll(store, next);
  return next;
}

/** Runs yt-dlp with a hard timeout and an output cap; resolves stdout. */
export function runYtDlp(args: string[], timeoutMs = 90_000): Promise<string> {
  return new Promise((resolve, reject) => {
    const proc = spawn(ytDlpPath(), args, { detached: true });
    let stdout = "";
    let stderr = "";
    let stopped = "";
    const stop = (reason: string) => {
      stopped = reason;
      if (proc.pid) { try { process.kill(-proc.pid, "SIGKILL"); } catch { proc.kill("SIGKILL"); } }
    };
    const timer = setTimeout(() => stop("yt-dlp melewati batas waktu."), timeoutMs);
    proc.stdout.on("data", (chunk) => { stdout += chunk.toString(); if (stdout.length > 8 * 1024 * 1024) stop("Output yt-dlp terlalu besar."); });
    proc.stderr.on("data", (chunk) => { stderr = (stderr + chunk.toString()).slice(-8000); });
    proc.on("error", (error) => { clearTimeout(timer); reject(error); });
    proc.on("close", (code) => {
      clearTimeout(timer);
      if (stopped) reject(new Error(stopped));
      else if (code === 0) resolve(stdout);
      else reject(new Error(stderr.trim().split("\n").filter((line) => line.startsWith("ERROR")).at(-1)?.replace(/^ERROR:\s*/, "") || "yt-dlp gagal membaca profil."));
    });
  });
}

export function createSourceMonitorPollDeps(): SourceMonitorPollDeps {
  const tiktok = isTiktokMonitoringEnabled();
  return {
    store: createSourceMonitorStore(),
    fetchItems: (monitor) => fetchMonitorItems(monitor, { fetch, runYtDlp: tiktok ? (args) => runYtDlp(args) : undefined }),
    createContent: (request) => contentEngine.createFromSource(request),
    now: () => new Date(),
  };
}
