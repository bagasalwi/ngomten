/**
 * Rilis minggu ini in the worker. `weekly-releases.poll` is a self-rescheduling job (like
 * source-monitor.poll): it runs the workspaces whose weekly time has come, sets their next time
 * and keeps exactly one pending poll job while any workspace has the feature on.
 * `weekly-releases.create` runs one workspace and week right away ("Buat sekarang").
 *
 * A run reads the week's anime from AniList, keeps the most popular TV/ONA series (never adult
 * ones), downloads their covers into the content's media and makes ONE draft carousel content.
 * The run row (weekly_release_runs) makes it once per workspace and week.
 */
import { createHash } from "node:crypto";
import { lookup } from "node:dns/promises";
import { db, schema } from "@ngomten/database";
import { eq } from "drizzle-orm";
import {
import { appTimeZone, timeZoneLabel } from "@ngomten/shared/src/timezone";
  WEEKLY_RELEASE_CREATOR,
  WEEKLY_RUN_MAX_ATTEMPTS,
  WEEKLY_RUN_RETRY_MS,
  WEEKLY_RUN_STALE_MS,
  buildWeeklyReleaseSlides,
  claimWeeklyReleaseRun,
  contentEngine,
  createWeeklyReleaseStore,
  enabledTemplateIds,
  ensureWeeklyReleasesPoll,
  nextWeeklyPollAt,
  nextWeeklyRunAt,
  normalizeWeeklyReleaseSettings,
  resolveWeeklyReleaseTemplate,
  weekWindowForKey,
  weekWindowWib,
  weeklyReleaseOutputName,
  weeklyReleaseSourceText,
  weeklyReleaseTitle,
  workspaceBrand,
  type WeekWindow,
  type WeeklyReleaseSettings,
  type WeeklyReleaseStartedBy,
  type WeeklyReleaseStore,
} from "@ngomten/content-engine";
import { fetchAiringWeek, fetchAnilistCover, groupShows, selectShows, type AiringEpisode, type MonitorFetchDeps, type WeeklyShow } from "@ngomten/source-adapters";
import { getStorageProvider, StoragePath } from "@ngomten/storage";

export interface WeeklyDraftInput {
  workspaceId: string;
  window: WeekWindow;
  shows: WeeklyShow[];
  templateId: string;
  settings: WeeklyReleaseSettings;
}

export interface WeeklyReleaseDeps {
  store: WeeklyReleaseStore;
  /** Every episode airing in the week (AniList). */
  fetchWeek(window: WeekWindow): Promise<AiringEpisode[]>;
  /** Templates the workspace may use (active in the bank and enabled there). */
  usableTemplateIds(workspaceId: string): Promise<Iterable<string>>;
  /** The content, its covers and its carousel; safe to call again for the same week. */
  createDraft(input: WeeklyDraftInput): Promise<{ contentId: string }>;
  now(): Date;
}

export type WeeklyRunOutcome =
  | { status: "created"; contentId: string; itemCount: number }
  | { status: "empty" }
  | { status: "failed"; error: string; attempts: number }
  | { status: "skipped"; reason: string; contentId?: string | null };

const message = (error: unknown) => (error instanceof Error ? error.message : String(error)).slice(0, 1000) || "Rilis minggu ini gagal dibuat.";

/** One workspace, one week: claim the week, read AniList, make the draft, record the outcome. */
export async function runWeeklyRelease(input: { workspaceId: string; weekKey: string; startedBy: WeeklyReleaseStartedBy }, deps: WeeklyReleaseDeps): Promise<WeeklyRunOutcome> {
  const window = weekWindowForKey(input.weekKey);
  if (!window) return { status: "skipped", reason: "invalid-week" };
  const claim = await claimWeeklyReleaseRun(deps.store, { ...input, now: deps.now() });
  if (!claim.claimed) return { status: "skipped", reason: claim.reason, contentId: claim.run?.contentId };
  const run = claim.run;
  try {
    const row = await deps.store.getSettings(input.workspaceId);
    const settings = normalizeWeeklyReleaseSettings(row?.enabled, row?.options);
    const templateId = resolveWeeklyReleaseTemplate(settings.templateId, await deps.usableTemplateIds(input.workspaceId));
    if (!templateId) throw new Error("Tidak ada template carousel bergambar yang aktif di workspace ini. Aktifkan satu di Template.");
    const shows = selectShows(groupShows(await deps.fetchWeek(window)), settings);
    if (!shows.length) {
      await deps.store.updateRun(run.id, { status: "empty", itemCount: 0, error: null });
      return { status: "empty" };
    }
    const { contentId } = await deps.createDraft({ workspaceId: input.workspaceId, window, shows, templateId, settings });
    await deps.store.updateRun(run.id, { status: "created", contentId, itemCount: shows.length, error: null });
    return { status: "created", contentId, itemCount: shows.length };
  } catch (error) {
    const text = message(error);
    console.warn(`[WeeklyReleases] ${input.workspaceId} ${input.weekKey} failed:`, text);
    await deps.store.updateRun(run.id, { status: "failed", error: text });
    return { status: "failed", error: text, attempts: run.attempts };
  }
}

/**
 * When a workspace runs next: its weekly slot; in an hour after a failure with tries left; or once
 * a run cut off by a worker restart counts as stale ("busy"). A retry never leaves the week.
 */
export function nextRunAfter(outcome: WeeklyRunOutcome, settings: WeeklyReleaseSettings, now: Date): Date {
  const slot = nextWeeklyRunAt(settings, now);
  const failedWithTries = outcome.status === "failed" && outcome.attempts < WEEKLY_RUN_MAX_ATTEMPTS;
  const busy = outcome.status === "skipped" && outcome.reason === "busy";
  if (!failedWithTries && !busy) return slot;
  const retry = new Date(now.getTime() + (busy ? WEEKLY_RUN_STALE_MS + 60_000 : WEEKLY_RUN_RETRY_MS));
  return retry < slot && retry < weekWindowWib(now).to ? retry : slot;
}

const COMPLETED_POLL_RETENTION_MS = 15 * 60_000;

/** The poll: every enabled workspace whose time has come, then the next poll job. */
export async function runWeeklyReleasesPoll(deps: WeeklyReleaseDeps): Promise<{ results: Array<{ workspaceId: string; outcome: WeeklyRunOutcome }>; nextPollAt: Date | null }> {
  const startedAt = deps.now();
  const results: Array<{ workspaceId: string; outcome: WeeklyRunOutcome }> = [];
  let next: Date | null = null;
  try {
    const due = (await deps.store.enabledSettings()).filter((row) => row.nextRunAt && row.nextRunAt.getTime() <= startedAt.getTime());
    for (const row of due) {
      const settings = normalizeWeeklyReleaseSettings(row.enabled, row.options);
      const { weekKey } = weekWindowWib(deps.now());
      const outcome = await runWeeklyRelease({ workspaceId: row.workspaceId, weekKey, startedBy: "schedule" }, deps)
        .catch((error): WeeklyRunOutcome => ({ status: "failed", error: message(error), attempts: WEEKLY_RUN_MAX_ATTEMPTS }));
      results.push({ workspaceId: row.workspaceId, outcome });
      await deps.store.setNextRunAt(row.workspaceId, nextRunAfter(outcome, settings, deps.now()));
      console.log(`[WeeklyReleases] ${row.workspaceId} ${weekKey}: ${outcome.status}${"reason" in outcome ? ` (${outcome.reason})` : ""}${"error" in outcome ? `: ${outcome.error}` : ""}`);
    }
  } finally {
    // Always reschedule from the stored settings, so changes made during the run are respected.
    next = nextWeeklyPollAt(await deps.store.enabledSettings(), deps.now());
    if (next) await ensureWeeklyReleasesPoll(deps.store, next);
    await deps.store.pruneCompletedPollJobs(new Date(startedAt.getTime() - COMPLETED_POLL_RETENTION_MS));
  }
  return { results, nextPollAt: next };
}

// --- the draft in the database --------------------------------------------------------------------

/** The covers as the content's media (one per anime, reused when the run is repeated). AniList id → asset id. */
export async function importCovers(contentId: string, shows: WeeklyShow[], fetchDeps: MonitorFetchDeps): Promise<Map<number, string>> {
  const storage = getStorageProvider();
  const existing = await db.select({ id: schema.mediaAssets.id, metadata: schema.mediaAssets.metadata }).from(schema.mediaAssets).where(eq(schema.mediaAssets.contentId, contentId));
  const images = new Map<number, string>();
  for (const [index, show] of shows.entries()) {
    const known = existing.find((asset) => Number((asset.metadata as any)?.anilistId) === show.media.id);
    if (known) { images.set(show.media.id, known.id); continue; }
    if (!show.media.coverUrl) continue;
    try {
      const image = await fetchAnilistCover(show.media.coverUrl, fetchDeps);
      // Renderers read JPEG, PNG and WebP; AniList serves JPEG (PNG for a few).
      if (image.mimeType === "image/avif") throw new Error("AVIF tidak dipakai.");
      const ext = image.mimeType === "image/png" ? "png" : image.mimeType === "image/webp" ? "webp" : "jpg";
      const checksum = createHash("sha256").update(image.bytes).digest("hex");
      const filename = `anilist-${show.media.id}.${ext}`;
      const storageKey = StoragePath.sourceMedia(contentId, filename);
      await storage.put(storageKey, image.bytes, image.mimeType);
      const id = `ast_${Date.now()}_anl_${index}_${Math.random().toString(36).slice(2, 6)}`;
      await db.insert(schema.mediaAssets).values({
        id, contentId, role: "source", type: "image", mimeType: image.mimeType, storageKey, originalFilename: filename,
        metadata: {
          provider: "anilist", anilistId: show.media.id, title: show.media.titleRomaji || show.media.titleEnglish, sourceUrl: image.url,
          pageUrl: show.media.url, sourceChecksum: checksum, sourceOrder: index, byteSize: image.bytes.byteLength, importedAt: new Date().toISOString(),
        },
      });
      images.set(show.media.id, id);
    } catch (error) {
      // Best effort: the page keeps an empty photo slot the editor can fill.
      console.warn(`[WeeklyReleases] cover skipped (${show.media.id}):`, message(error));
    }
  }
  return images;
}

export async function createWeeklyReleaseDraft(input: WeeklyDraftInput, fetchDeps: MonitorFetchDeps): Promise<{ contentId: string }> {
  const { workspaceId, window, shows, templateId, settings } = input;
  // The week's source key makes the content once per workspace even if two runs race.
  const { content } = await contentEngine.createContent({
    workspaceId,
    sourceType: "text",
    sourceKey: `weekly-releases:anime:${window.weekKey}`,
    title: weeklyReleaseTitle(window),
    sourceText: weeklyReleaseSourceText(window, shows, settings.titleLanguage),
    context: `Jadwal tayang anime minggu ini dari AniList (jam ${timeZoneLabel(appTimeZone())}).`,
    createdBy: WEEKLY_RELEASE_CREATOR,
    // No processing: the title stays, nothing is rendered or published. The caption is written in the editor.
    enqueueProcessing: false,
  });
  const outputs = await db.select({ id: schema.contentOutputs.id, config: schema.contentOutputs.config }).from(schema.contentOutputs).where(eq(schema.contentOutputs.contentId, content.id));
  if (outputs.some((output) => (output.config as any)?.weeklyRelease?.weekKey === window.weekKey)) return { contentId: content.id };

  const images = await importCovers(content.id, shows, fetchDeps);
  const brand = await workspaceBrand(workspaceId);
  const initialSlides = buildWeeklyReleaseSlides({ templateId, window, shows, images, titleLanguage: settings.titleLanguage, instagram: brand.instagram });
  await contentEngine.createOutput({
    contentId: content.id,
    workspaceId,
    type: "carousel",
    name: weeklyReleaseOutputName(templateId),
    templateId,
    config: {
      imageMode: "carousel", imageTemplateId: templateId, variantId: "classic",
      sourceAssetIds: shows.map((show) => images.get(show.media.id)).filter(Boolean),
      // aiSynced: the pages are written from AniList; nothing replaces them with AI copy.
      autoGenerated: true, aiSynced: true, aspectRatio: "4:5",
      weeklyRelease: { kind: "anime", weekKey: window.weekKey, source: "anilist", animeIds: shows.map((show) => show.media.id) },
    },
    initialSlides,
  });
  return { contentId: content.id };
}

export function createWeeklyReleaseDeps(): WeeklyReleaseDeps {
  const fetchDeps: MonitorFetchDeps = { fetch: globalThis.fetch, resolveHost: async (host) => (await lookup(host, { all: true })).map((entry) => entry.address) };
  return {
    store: createWeeklyReleaseStore(),
    fetchWeek: (window) => fetchAiringWeek(window, { fetch: globalThis.fetch }),
    usableTemplateIds: (workspaceId) => enabledTemplateIds(workspaceId),
    createDraft: (input) => createWeeklyReleaseDraft(input, fetchDeps),
    now: () => new Date(),
  };
}
