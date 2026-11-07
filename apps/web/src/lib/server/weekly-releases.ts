import { db, schema } from "@mokusocial/database";
import { inArray } from "drizzle-orm";
import { JobType } from "@mokusocial/shared";
import {
  WEEKLY_RELEASE_KIND,
  WEEKLY_RUN_STALE_MS,
  contentEngine,
  createWeeklyReleaseStore,
  ensureWeeklyReleasesPoll,
  formatWeekRange,
  listWorkspaceTemplates,
  nextWeeklyPollAt,
  nextWeeklyRunAt,
  normalizeWeeklyReleaseSettings,
  parseWeeklyReleaseInput,
  resolveWeeklyReleaseTemplate,
  weekWindowForKey,
  weekWindowWib,
  weeklyReleaseTemplateChoices,
  type WeeklyReleaseSettings,
  type WeeklyReleaseStore,
} from "@mokusocial/content-engine";

/**
 * Rilis minggu ini on the web: the card on /sources (workspace admins) reads and saves the
 * workspace's settings here and asks the worker for a run now ("Buat sekarang").
 */

export interface WeeklyReleaseRunView {
  weekKey: string;
  range: string;
  status: string;
  startedBy: string;
  itemCount: number;
  error: string | null;
  updatedAt: string;
  /** The draft, while it still exists. */
  content: { id: string; title: string } | null;
}

export interface WeeklyReleaseOverview {
  settings: WeeklyReleaseSettings;
  /** Template choices: the workspace's enabled carousels with a photo on every page. */
  templates: Array<{ id: string; name: string }>;
  /** The template a run would use now (the chosen one, else the first usable); null = none usable. */
  effectiveTemplateId: string | null;
  nextRunAt: string | null;
  week: { key: string; range: string };
  runs: WeeklyReleaseRunView[];
}

async function usableTemplates(workspaceId: string) {
  return weeklyReleaseTemplateChoices(await listWorkspaceTemplates(workspaceId));
}

export async function weeklyReleaseOverview(workspaceId: string, store: WeeklyReleaseStore = createWeeklyReleaseStore(), now = new Date()): Promise<WeeklyReleaseOverview> {
  const [row, templates, runs] = await Promise.all([store.getSettings(workspaceId), usableTemplates(workspaceId), store.recentRuns(workspaceId, 4)]);
  const settings = normalizeWeeklyReleaseSettings(row?.enabled, row?.options);
  const contentIds = runs.map((run) => run.contentId).filter((id): id is string => Boolean(id));
  const contents = contentIds.length
    ? await db.select({ id: schema.contents.id, title: schema.contents.title }).from(schema.contents).where(inArray(schema.contents.id, contentIds))
    : [];
  const week = weekWindowWib(now);
  return {
    settings,
    templates,
    effectiveTemplateId: resolveWeeklyReleaseTemplate(settings.templateId, templates.map((template) => template.id)),
    nextRunAt: settings.enabled && row?.nextRunAt ? row.nextRunAt.toISOString() : null,
    week: { key: week.weekKey, range: formatWeekRange(week) },
    runs: runs.map((run) => {
      const window = weekWindowForKey(run.weekKey);
      const content = contents.find((item) => item.id === run.contentId);
      return {
        weekKey: run.weekKey, range: window ? formatWeekRange(window) : run.weekKey, status: run.status, startedBy: run.startedBy,
        itemCount: run.itemCount, error: run.error, updatedAt: run.updatedAt.toISOString(), content: content ? { id: content.id, title: content.title || "Rilis minggu ini" } : null,
      };
    }),
  };
}

/** Save the card; switching on schedules the next weekly time and makes sure the poll job waits for it. */
export async function saveWeeklyReleaseSettings(workspaceId: string, body: unknown, userId: string | null, store: WeeklyReleaseStore = createWeeklyReleaseStore(), now = new Date()): Promise<{ settings: WeeklyReleaseSettings } | { error: string }> {
  const templates = await usableTemplates(workspaceId);
  const parsed = parseWeeklyReleaseInput(body, templates.map((template) => template.id));
  if ("error" in parsed) return parsed;
  const nextRunAt = parsed.enabled ? nextWeeklyRunAt(parsed, now) : null;
  await store.saveSettings(workspaceId, parsed, nextRunAt, userId);
  if (nextRunAt) {
    const pollAt = nextWeeklyPollAt(await store.enabledSettings(), now);
    if (pollAt) await ensureWeeklyReleasesPoll(store, pollAt);
  }
  return { settings: parsed };
}

/** Self-heal: a lost poll chain (e.g. a database outage used up its retries) is queued again. */
export async function healWeeklyReleasesPoll(store: WeeklyReleaseStore = createWeeklyReleaseStore(), now = new Date()) {
  const pollAt = nextWeeklyPollAt(await store.enabledSettings(), now);
  if (pollAt) await ensureWeeklyReleasesPoll(store, pollAt);
}

export type RunNowResult =
  | { queued: true; weekKey: string }
  | { queued: false; status: 409; error: string; contentId?: string }
  | { queued: false; status: 400; error: string };

/**
 * "Buat sekarang": this week's draft right away (whether or not the schedule is on). A week whose
 * draft still exists is not made twice; a deleted, empty or failed week is made again.
 */
export async function requestWeeklyReleaseNow(workspaceId: string, store: WeeklyReleaseStore = createWeeklyReleaseStore(), now = new Date()): Promise<RunNowResult> {
  const templates = await usableTemplates(workspaceId);
  if (!templates.length) return { queued: false, status: 400, error: "Aktifkan dulu satu template carousel bergambar (mis. Classic White atau Mokultur · Know Your Culture) di Template." };
  const { weekKey } = weekWindowWib(now);
  const run = await store.findRun(workspaceId, WEEKLY_RELEASE_KIND, weekKey);
  // A run cut off by a worker restart is taken over once it is stale.
  if (run?.status === "running" && now.getTime() - run.updatedAt.getTime() <= WEEKLY_RUN_STALE_MS) {
    return { queued: false, status: 409, error: "Draft minggu ini sedang dibuat. Tunggu sebentar." };
  }
  if (run?.status === "created" && run.contentId && await store.contentExists(run.contentId)) {
    return { queued: false, status: 409, error: "Draft minggu ini sudah ada di Konten.", contentId: run.contentId };
  }
  await contentEngine.enqueueJob(JobType.WEEKLY_RELEASES_CREATE, { workspaceId, weekKey });
  return { queued: true, weekKey };
}
