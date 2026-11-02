import { JobType } from "@mokusocial/shared";
import { publicFetch } from "@mokusocial/shared/src/public-fetch";
import { buildRequestedOutputInputs, createRequestedOutputs } from "../../web/src/lib/server/output-plan";
import type { MonitorOutputRequest } from "@mokusocial/source-adapters";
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
  enabledTemplateIds,
  workspaceBrand,
  type SourceMonitor,
  type SourceMonitorItemRow,
  type SourceMonitorStore,
} from "@mokusocial/content-engine";
import {
  fetchMonitorItems,
  isInboxMonitor,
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
  /** Creates the content in the monitor's workspace (`workspaceId`). */
  createContent(request: ContentRequest & { workspaceId: string; createdBy: string; outputs?: MonitorOutputRequest[] }): Promise<{ content: { id: string }; created: boolean }>;
  now(): Date;
}

export interface MonitorCheckResult {
  monitorId: string;
  created: number;
  existing: number;
  skipped: number;
  failed: number;
  seen: number;
  /** Items put in Draft sumber (sources that do not make content right away). */
  listed: number;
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
  const result: MonitorCheckResult = { monitorId: monitor.id, created: 0, existing: 0, skipped: 0, failed: 0, seen: 0, listed: 0 };
  const nextCheckAt = new Date(now.getTime() + normalizeIntervalMinutes(monitor.intervalMinutes) * 60_000);
  try {
    const fetched = await deps.fetchItems(monitor);
    const options = { ...(monitor.options || {}), ...(fetched.optionsPatch || {}) };
    const seenKeys = await deps.store.seenItemKeys(monitor.id, fetched.items.map((item) => item.key));
    const plan = planMonitorRun({ ...monitor, options }, fetched.items, seenKeys);
    const rows: SourceMonitorItemRow[] = [];
    const errors: string[] = [];

    // Draft sumber: list new items for a person to pick; no content, no AI.
    const inbox = isInboxMonitor(options);
    for (const item of inbox ? plan.candidates : []) {
      if (result.listed >= plan.limit) { rows.push(itemRow(monitor.id, item, "seen")); result.seen++; continue; }
      rows.push(itemRow(monitor.id, item, "inbox", { summary: item.summary ?? null }));
      result.listed++;
    }
    for (const item of inbox ? [] : plan.candidates) {
      if (result.created >= plan.limit) {
        rows.push(itemRow(monitor.id, item, "skipped"));
        result.skipped++;
        continue;
      }
      try {
        const request = itemToContentRequest(monitor.kind, item, options);
        const created = await deps.createContent({ ...request, workspaceId: monitor.workspaceId, createdBy: sourceMonitorCreator(monitor.id), ...(options.outputs?.length ? { outputs: options.outputs } : {}) });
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
    result.seen += plan.seen.length;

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
  // Monitors of a workspace whose "Sumber otomatis" switch is off wait (their own state stays).
  const paused = deps.store.pausedWorkspaces ? await deps.store.pausedWorkspaces() : new Set<string>();
  try {
    const due = selectDueMonitors((await deps.store.listActiveMonitors()).filter((monitor) => !paused.has(monitor.workspaceId)), startedAt);
    for (const monitor of due) {
      const checked = await checkSourceMonitor(monitor, deps);
      results.push(checked);
      console.log(`[SourceMonitor] ${monitor.kind} ${monitor.label}: ${checked.listed} ke Draft sumber, ${checked.created} baru, ${checked.existing} sudah ada, ${checked.skipped} dilewati, ${checked.seen} ditandai${checked.error ? `, error: ${checked.error}` : ""}`);
    }
  } finally {
    // Always reschedule from the stored state, so edits made during the run are respected.
    next = nextPollAt((await deps.store.listActiveMonitors()).filter((monitor) => !paused.has(monitor.workspaceId)), deps.now());
    if (next) await ensureSourceMonitorPoll(deps.store, next);
    await deps.store.pruneCompletedPollJobs(new Date(startedAt.getTime() - COMPLETED_POLL_RETENTION_MS));
    // Draft sumber housekeeping: old drafts set aside, the same story from several sites grouped.
    await deps.store.tidyDrafts?.(deps.now()).catch((error) => console.warn("[SourceMonitor] Draft sumber tidy failed:", message(error)));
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
    fetchItems: (monitor) => fetchMonitorItems(monitor, { fetch: publicFetch as unknown as typeof fetch, runYtDlp: tiktok ? (args) => runYtDlp(args) : undefined }),
    createContent: (request) => createMonitorContent(request),
    now: () => new Date(),
  };
}

/**
 * Create a monitored item. With per-source outputs it follows the "Buat juga" flow: the content
 * is stored without processing, the chosen outputs are created, then processing starts once.
 */
export async function createMonitorContent(
  request: ContentRequest & { workspaceId: string; createdBy: string; outputs?: MonitorOutputRequest[] },
  engine: Pick<typeof contentEngine, "createFromSource" | "createOutput" | "enqueueJob"> = contentEngine,
) {
  const { outputs: requested, ...contentRequest } = request;
  // A template the workspace switched off since the monitor was saved is skipped.
  const enabled = request.workspaceId ? await enabledTemplateIds(request.workspaceId) : null;
  const outputs = enabled ? requested?.filter((output) => enabled.has(output.templateId)) : requested;
  if (!outputs?.length) return engine.createFromSource(contentRequest);
  const result = await engine.createFromSource({ ...contentRequest, enqueueProcessing: false });
  if (!result.created) return result;
  try {
    // The monitor's workspace brand: its byline signs single images, its tagline seeds News New.
    const brand = await workspaceBrand(request.workspaceId);
    const inputs = buildRequestedOutputInputs({
      contentId: result.content.id, requests: outputs, title: result.content.title,
      summary: String(contentRequest.context || contentRequest.sourceText || "").trim(), author: brand.byline, brand,
    });
    await createRequestedOutputs(inputs, (input) => engine.createOutput(input as any));
  } finally {
    // Even if an output could not be created, the content must still be processed.
    await engine.enqueueJob(JobType.CONTENT_PROCESS, { contentId: result.content.id });
  }
  return result;
}
