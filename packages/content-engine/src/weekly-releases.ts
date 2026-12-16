/**
 * Rilis minggu ini: every week (in the app's zone: APP_TIMEZONE, default Asia/Jakarta = WIB), for each workspace that turned it on, the anime
 * airing that week become ONE draft carousel content, "Tayang minggu ini · <tanggal>": a cover, a
 * page per anime and a closing page. Nothing is published; the draft waits in Konten.
 *
 * This module holds what the web app and the worker share: the week in WIB, the settings, the
 * pages, the run bookkeeping (one draft per workspace per week) and the self-rescheduling poll job.
 * AniList itself is read in @ngomten/source-adapters (anilist.ts); the worker runs the job
 * (apps/worker/src/weekly-releases.ts). Database access goes through WeeklyReleaseStore so the
 * rules are tested without a database.
 */
import { db, schema } from "@ngomten/database";
import { and, desc, eq, inArray, lt } from "drizzle-orm";
import { JobStatus, JobType, appTimeZone, fromWallTime, timeZoneLabel, toWallTime } from "@ngomten/shared";
import { IMAGE_DESIGNS, imageDesignForTemplate, stikerLayoutFor, bincangLayoutFor } from "@ngomten/template-engine";
import { planPollJobs, type PendingPollJob, type PollJobPlan } from "./source-monitors";

export const WEEKLY_RELEASE_KIND = "anime";
/** contents.created_by of the drafts. */
export const WEEKLY_RELEASE_CREATOR = "weekly-releases:anime";
/**
 * Asia/Jakarta is UTC+7 all year (no daylight saving). Kept for callers; the week math below uses
 * the app's zone (appTimeZone()) through toWallTime / fromWallTime, which is this for Jakarta.
 */
export const WIB_OFFSET_MS = 7 * 60 * 60_000;
const DAY_MS = 24 * 60 * 60_000;

/**
 * Carousel templates whose pages each carry a photo, in the order the automatic choice prefers:
 * the Stiker kit's KYC, Bincang's Carousel foto, then the classic carousels.
 */
export const WEEKLY_RELEASE_TEMPLATE_IDS: readonly string[] = [
  "tmpl_stiker_kyc",
  "tmpl_bincang_carousel_foto",
  "tmpl_classic_white_images",
  "tmpl_spotlight_images",
  "tmpl_cinema_images",
  "tmpl_notes_images",
  "tmpl_news_poster_images",
  "tmpl_carousel_editorial_v1",
];

export type TitleLanguage = "romaji" | "english";

export interface WeeklyReleaseOptions {
  /** "" = the first enabled template of WEEKLY_RELEASE_TEMPLATE_IDS. */
  templateId: string;
  maxItems: number;
  skipSequels: boolean;
  titleLanguage: TitleLanguage;
  /** 1 = Senin … 7 = Minggu. */
  weekday: number;
  /** "HH:MM" in WIB. */
  time: string;
}
export interface WeeklyReleaseSettings extends WeeklyReleaseOptions { enabled: boolean }

export const WEEKLY_RELEASE_LIMITS = { minItems: 3, maxItems: 15 } as const;
export const WEEKLY_RELEASE_DEFAULTS: Readonly<WeeklyReleaseSettings> = Object.freeze({
  enabled: false, templateId: "", maxItems: 8, skipSequels: false, titleLanguage: "romaji", weekday: 1, time: "07:00",
});

export const WEEKDAYS_ID = ["Senin", "Selasa", "Rabu", "Kamis", "Jumat", "Sabtu", "Minggu"] as const;
const MONTHS_ID = ["Jan", "Feb", "Mar", "Apr", "Mei", "Jun", "Jul", "Agu", "Sep", "Okt", "Nov", "Des"];
const TIME = /^([01]\d|2[0-3]):([0-5]\d)$/;
const WEEK_KEY = /^(\d{4})-(\d{2})-(\d{2})$/;

// --- the week in WIB ------------------------------------------------------------------------------

export interface WeekWindow {
  /** Monday 00:00 WIB. */
  from: Date;
  /** The next Monday 00:00 WIB (exclusive): Sunday 23:59:59 is the last second in the week. */
  to: Date;
  /** Monday's date in WIB, "2026-10-26". */
  weekKey: string;
}

const pad = (value: number) => String(value).padStart(2, "0");
const isoDay = (utcMidnight: number) => {
  const day = new Date(utcMidnight);
  return `${day.getUTCFullYear()}-${pad(day.getUTCMonth() + 1)}-${pad(day.getUTCDate())}`;
};

/** Monday 00:00 (wall clock, as UTC ms) to the next Monday 00:00, as instants in `timeZone`. */
const windowFromMonday = (monday: number, weekKey: string, timeZone: string): WeekWindow =>
  ({ from: fromWallTime(monday, timeZone), to: fromWallTime(monday + 7 * DAY_MS, timeZone), weekKey });

/** The Monday-to-Sunday week (WIB, or the app's zone) that `now` falls in. */
export function weekWindowWib(now: Date, timeZone: string = appTimeZone()): WeekWindow {
  const wib = new Date(toWallTime(now, timeZone));
  const sinceMonday = (wib.getUTCDay() + 6) % 7;
  const monday = Date.UTC(wib.getUTCFullYear(), wib.getUTCMonth(), wib.getUTCDate() - sinceMonday);
  return windowFromMonday(monday, isoDay(monday), timeZone);
}

/** The week a key names; null unless it is a real Monday ("2026-10-26"). */
export function weekWindowForKey(weekKey: unknown, timeZone: string = appTimeZone()): WeekWindow | null {
  const match = typeof weekKey === "string" ? WEEK_KEY.exec(weekKey) : null;
  if (!match) return null;
  const monday = Date.UTC(Number(match[1]), Number(match[2]) - 1, Number(match[3]));
  if (isoDay(monday) !== weekKey || new Date(monday).getUTCDay() !== 1) return null;
  return windowFromMonday(monday, weekKey, timeZone);
}

/** "26 Okt–1 Nov 2026", "2–8 Nov 2026", "29 Des 2025–4 Jan 2026"; withYear false drops the year. */
export function formatWeekRange(window: Pick<WeekWindow, "from">, withYear = true, timeZone: string = appTimeZone()): string {
  const start = new Date(toWallTime(window.from, timeZone));
  const end = new Date(start.getTime() + 6 * DAY_MS);
  const day = (date: Date, month: boolean) => `${date.getUTCDate()}${month ? ` ${MONTHS_ID[date.getUTCMonth()]}` : ""}`;
  const sameYear = start.getUTCFullYear() === end.getUTCFullYear();
  const sameMonth = sameYear && start.getUTCMonth() === end.getUTCMonth();
  const head = `${day(start, !sameMonth)}${withYear && !sameYear ? ` ${start.getUTCFullYear()}` : ""}`;
  return `${head}–${day(end, true)}${withYear ? ` ${end.getUTCFullYear()}` : ""}`;
}

export function weeklyReleaseTitle(window: Pick<WeekWindow, "from">): string {
  return `Tayang minggu ini · ${formatWeekRange(window)}`;
}

/** An airing time (unix seconds) in WIB (the app's zone): "Senin", "27 Okt", "22.00". */
export function wibParts(unixSeconds: number, timeZone: string = appTimeZone()): { weekday: string; date: string; time: string } {
  const at = new Date(toWallTime(unixSeconds * 1000, timeZone));
  return {
    weekday: WEEKDAYS_ID[(at.getUTCDay() + 6) % 7],
    date: `${at.getUTCDate()} ${MONTHS_ID[at.getUTCMonth()]}`,
    time: `${pad(at.getUTCHours())}.${pad(at.getUTCMinutes())}`,
  };
}

/** The next weekday + time (WIB, or the app's zone) strictly after `now`. */
export function nextWeeklyRunAt(schedule: Pick<WeeklyReleaseOptions, "weekday" | "time">, now: Date, timeZone: string = appTimeZone()): Date {
  const [hours, minutes] = (TIME.test(schedule.time) ? schedule.time : WEEKLY_RELEASE_DEFAULTS.time).split(":").map(Number);
  const weekday = Number.isInteger(schedule.weekday) && schedule.weekday >= 1 && schedule.weekday <= 7 ? schedule.weekday : 1;
  const wib = new Date(toWallTime(now, timeZone));
  const today = (wib.getUTCDay() + 6) % 7 + 1;
  const wall = Date.UTC(wib.getUTCFullYear(), wib.getUTCMonth(), wib.getUTCDate() + ((weekday - today + 7) % 7), hours, minutes);
  const at = fromWallTime(wall, timeZone);
  // Same weekday, time already past: next week's (again on the wall clock, so DST keeps the hour).
  return at.getTime() <= now.getTime() ? fromWallTime(wall + 7 * DAY_MS, timeZone) : at;
}

// --- settings -------------------------------------------------------------------------------------

const clampItems = (value: unknown) => {
  const number = Math.round(Number(value));
  return Number.isFinite(number) ? Math.min(WEEKLY_RELEASE_LIMITS.maxItems, Math.max(WEEKLY_RELEASE_LIMITS.minItems, number)) : WEEKLY_RELEASE_DEFAULTS.maxItems;
};

/** Stored (or missing) settings as a complete, safe value. */
export function normalizeWeeklyReleaseSettings(enabled: unknown, options: unknown): WeeklyReleaseSettings {
  const value = options && typeof options === "object" ? options as Record<string, unknown> : {};
  const weekday = Number(value.weekday);
  return {
    enabled: enabled === true || enabled === 1,
    templateId: typeof value.templateId === "string" && WEEKLY_RELEASE_TEMPLATE_IDS.includes(value.templateId) ? value.templateId : "",
    maxItems: value.maxItems === undefined ? WEEKLY_RELEASE_DEFAULTS.maxItems : clampItems(value.maxItems),
    skipSequels: value.skipSequels === true,
    titleLanguage: value.titleLanguage === "english" ? "english" : "romaji",
    weekday: Number.isInteger(weekday) && weekday >= 1 && weekday <= 7 ? weekday : WEEKLY_RELEASE_DEFAULTS.weekday,
    time: typeof value.time === "string" && TIME.test(value.time) ? value.time : WEEKLY_RELEASE_DEFAULTS.time,
  };
}

export function weeklyReleaseOptions(settings: WeeklyReleaseSettings): WeeklyReleaseOptions {
  const { enabled: _enabled, ...options } = settings;
  return options;
}

/**
 * A save request checked against the templates the workspace may use (enabled, with a photo on
 * every page). An Indonesian message when something cannot be saved.
 */
export function parseWeeklyReleaseInput(body: unknown, usableTemplateIds: readonly string[]): WeeklyReleaseSettings | { error: string } {
  const value = body && typeof body === "object" ? body as Record<string, unknown> : {};
  const maxItems = Number(value.maxItems);
  if (!Number.isInteger(maxItems) || maxItems < WEEKLY_RELEASE_LIMITS.minItems || maxItems > WEEKLY_RELEASE_LIMITS.maxItems) {
    return { error: `Jumlah anime ${WEEKLY_RELEASE_LIMITS.minItems}–${WEEKLY_RELEASE_LIMITS.maxItems}.` };
  }
  const weekday = Number(value.weekday);
  if (!Number.isInteger(weekday) || weekday < 1 || weekday > 7) return { error: "Pilih hari pembuatan." };
  if (typeof value.time !== "string" || !TIME.test(value.time)) return { error: "Jam pembuatan harus berformat 07:00." };
  const templateId = typeof value.templateId === "string" ? value.templateId : "";
  if (templateId && !usableTemplateIds.includes(templateId)) return { error: "Template itu tidak aktif di workspace ini atau tidak punya foto di setiap halaman." };
  const enabled = value.enabled === true;
  if (enabled && !usableTemplateIds.length) return { error: "Aktifkan dulu satu template carousel bergambar (mis. Classic White atau Stiker · Tahukah Kamu) di Template." };
  return normalizeWeeklyReleaseSettings(enabled, { ...value, templateId, maxItems, weekday });
}

/** The workspace's templates that fit (enabled and in WEEKLY_RELEASE_TEMPLATE_IDS), in the workspace's order. */
export function weeklyReleaseTemplateChoices<T extends { id: string; name?: string | null; isActive?: boolean | null }>(workspaceTemplates: T[]): Array<{ id: string; name: string }> {
  return workspaceTemplates
    .filter((template) => template.isActive && WEEKLY_RELEASE_TEMPLATE_IDS.includes(template.id))
    .map((template) => ({ id: template.id, name: template.name || IMAGE_DESIGNS.find((design) => design.id === template.id)?.name || template.id }));
}

/** The template a run uses: the chosen one while it is usable, else the first usable in preference order. */
export function resolveWeeklyReleaseTemplate(preferred: string, usableTemplateIds: Iterable<string>): string | null {
  const usable = new Set(usableTemplateIds);
  if (preferred && usable.has(preferred) && WEEKLY_RELEASE_TEMPLATE_IDS.includes(preferred)) return preferred;
  return WEEKLY_RELEASE_TEMPLATE_IDS.find((id) => usable.has(id)) ?? null;
}

// --- the pages ------------------------------------------------------------------------------------

/** What a page needs of an anime (a WeeklyShow from @ngomten/source-adapters fits). */
export interface ReleaseShow {
  airingAt: number;
  episodes: number[];
  media: {
    id: number;
    url: string;
    titleRomaji: string;
    titleEnglish: string;
    episodes: number | null;
    studio: string;
    genres: string[];
    popularity: number;
  };
}

export type ReleaseSlide = { templateSlideType: "cover" | "textImage" | "closing"; content: Record<string, unknown>; styleOverrides?: Record<string, unknown> };

const titleOf = (media: ReleaseShow["media"], language: TitleLanguage) =>
  language === "english" ? media.titleEnglish || media.titleRomaji : media.titleRomaji || media.titleEnglish;
const otherTitleOf = (media: ReleaseShow["media"], language: TitleLanguage) => {
  const other = language === "english" ? media.titleRomaji : media.titleEnglish;
  return other && other.toLowerCase() !== titleOf(media, language).toLowerCase() ? other : "";
};

/** "Episode 5 dari 12", "Episode 1 · Tayang perdana", "Episode 12 · Terakhir", "Episode 5–6". */
export function episodeLabel(episodes: number[], total: number | null): string {
  const list = [...new Set(episodes.filter((episode) => Number.isFinite(episode) && episode > 0))].sort((a, b) => a - b);
  if (!list.length) return "";
  const first = list[0], last = list[list.length - 1];
  const contiguous = last - first === list.length - 1;
  const numbers = list.length === 1 ? `Episode ${first}` : contiguous ? `Episode ${first}–${last}` : `Episode ${list.join(", ")}`;
  if (first === 1) return `${numbers} · Tayang perdana`;
  if (total && last >= total) return `${numbers} · Terakhir`;
  return total && list.length === 1 ? `${numbers} dari ${total}` : numbers;
}

/** The page text under an anime's title: when (WIB), which episode, studio and genres. */
export function showPageLines(show: ReleaseShow, language: TitleLanguage, withOtherTitle: boolean): string[] {
  const when = wibParts(show.airingAt);
  const other = withOtherTitle ? otherTitleOf(show.media, language) : "";
  return [
    other.length && other.length <= 70 ? other : "",
    `${when.weekday}, ${when.date} · ${when.time} ${timeZoneLabel(appTimeZone(), show.airingAt * 1000)}`,
    episodeLabel(show.episodes, show.media.episodes),
    [show.media.studio, show.media.genres.slice(0, 2).join(", ")].filter(Boolean).join(" · "),
  ].filter(Boolean);
}

/**
 * The carousel: a cover, one page per anime (in airing order) and a closing page, written for the
 * template's fields. The Stiker kit's KYC and Bincang's Carousel foto keep line breaks and
 * number their pages; the classic designs take one line of text and the day + time as the badge.
 * `images` maps an AniList id to its cover's media asset id (missing = an empty photo slot).
 */
export function buildWeeklyReleaseSlides(input: {
  templateId: string;
  window: Pick<WeekWindow, "from">;
  shows: ReleaseShow[];
  images: ReadonlyMap<number, string>;
  titleLanguage?: TitleLanguage;
  /** The workspace's Instagram handle, for the closing page ("Follow @…"). */
  instagram?: string;
}): ReleaseSlide[] {
  const language = input.titleLanguage || "romaji";
  const design = imageDesignForTemplate(input.templateId);
  const bincang = bincangLayoutFor(input.templateId) === "carousel-foto";
  const kit = stikerLayoutFor(input.templateId) === "kyc";
  const multiline = bincang || kit;
  const source = bincang || kit ? "AniList" : "Sumber: AniList";
  const byPopularity = [...input.shows].sort((a, b) => b.media.popularity - a.media.popularity);
  const imageOf = (show: ReleaseShow | undefined) => (show && input.images.get(show.media.id)) || "";
  const photo = (show: ReleaseShow | undefined) => ({ image: imageOf(show), cropX: 50, cropY: 30 });
  const handle = (input.instagram || "").trim().replace(/^@+/, "");
  const style = { variantId: "classic" };

  const cover: ReleaseSlide = {
    templateSlideType: "cover",
    content: {
      // KYC's badge is its episode number; the others show the pillar and the week.
      badge: kit ? "" : `Anime · ${formatWeekRange(input.window, false)}`,
      title: "Anime yang tayang **minggu ini**",
      // Bincang's cover line is its swipe hint (empty = "Geser →").
      subtitle: bincang ? "" : `${formatWeekRange(input.window)} · jam tayang ${timeZoneLabel(appTimeZone(), input.window.from)}`,
      ...(kit ? {} : { source }),
      ...photo(byPopularity[0]),
    },
    styleOverrides: style,
  };
  const pages: ReleaseSlide[] = input.shows.map((show) => {
    const when = wibParts(show.airingAt);
    return {
      templateSlideType: "textImage",
      content: {
        ...(multiline ? {} : { badge: `${when.weekday} · ${when.time} ${timeZoneLabel(appTimeZone(), show.airingAt * 1000)}` }),
        heading: titleOf(show.media, language),
        body: showPageLines(show, language, multiline).join(multiline ? "\n" : " · "),
        source,
        ...photo(show),
        // Carousel foto: the cover art fills the page (a poster is close to 3:4).
        ...(bincang ? { nkPhoto: "penuh" } : {}),
      },
      styleOverrides: style,
    };
  });
  const closing: ReleaseSlide = {
    templateSlideType: "closing",
    content: {
      cta: "Mau nonton yang **mana** dulu?",
      handle: handle ? `Follow @${handle}` : "",
      ...(bincang ? photo(byPopularity[1] || byPopularity[0]) : {}),
      // Spotlight, Cinema, Notes and News Poster draw the closing page in their own palette only when marked.
      ...(design && ["spotlight", "cinema", "notes", "news-poster"].includes(design) ? { pageLayout: true } : {}),
    },
    styleOverrides: style,
  };
  return [cover, ...pages, closing];
}

/** The content's source text: the week's list, the material a caption is written from. */
export function weeklyReleaseSourceText(window: Pick<WeekWindow, "from">, shows: ReleaseShow[], language: TitleLanguage = "romaji"): string {
  const lines = shows.map((show, index) => {
    const other = otherTitleOf(show.media, language);
    return `${index + 1}. ${titleOf(show.media, language)}${other ? ` (${other})` : ""} — ${showPageLines(show, language, false).join(" · ")} · ${show.media.url}`;
  });
  return [`Anime yang tayang minggu ini, ${formatWeekRange(window)} (jam ${timeZoneLabel(appTimeZone(), window.from)}). Data jadwal: AniList.`, lines.join("\n")].join("\n\n").slice(0, 8000);
}

export function weeklyReleaseOutputName(templateId: string): string {
  return `Carousel: ${IMAGE_DESIGNS.find((template) => template.id === templateId)?.name || "Rilis minggu ini"}`;
}

// --- runs: one draft per workspace per week -------------------------------------------------------

export type WeeklyReleaseRun = typeof schema.weeklyReleaseRuns.$inferSelect;
export type WeeklyReleaseRunStatus = "running" | "created" | "empty" | "failed";
export type WeeklyReleaseStartedBy = "schedule" | "manual";

/** A run left "running" this long ago was cut off (worker restart): it may be taken over. */
export const WEEKLY_RUN_STALE_MS = 30 * 60_000;
/** A scheduled run that keeps failing stops after this many tries; "Buat sekarang" can still run it. */
export const WEEKLY_RUN_MAX_ATTEMPTS = 3;
/** A failed scheduled run is tried again this much later. */
export const WEEKLY_RUN_RETRY_MS = 60 * 60_000;

export type ClaimDecision = { claim: true } | { claim: false; reason: "exists" | "busy" | "deleted" | "empty" | "gave-up" };

/**
 * Whether a run may (re)start the week's draft. The schedule makes a week once: never again once
 * it made a draft (even one a person deleted since) or found nothing, and a failing week only
 * WEEKLY_RUN_MAX_ATTEMPTS times. "Buat sekarang" may redo anything except a draft that still exists.
 */
export function decideClaim(run: Pick<WeeklyReleaseRun, "status" | "attempts" | "updatedAt"> | null, input: { startedBy: WeeklyReleaseStartedBy; now: Date; contentExists: boolean }): ClaimDecision {
  if (!run) return { claim: true };
  const manual = input.startedBy === "manual";
  if (run.status === "running") return input.now.getTime() - run.updatedAt.getTime() > WEEKLY_RUN_STALE_MS ? { claim: true } : { claim: false, reason: "busy" };
  if (run.status === "created") return input.contentExists ? { claim: false, reason: "exists" } : manual ? { claim: true } : { claim: false, reason: "deleted" };
  if (run.status === "empty") return manual ? { claim: true } : { claim: false, reason: "empty" };
  return manual || run.attempts < WEEKLY_RUN_MAX_ATTEMPTS ? { claim: true } : { claim: false, reason: "gave-up" };
}

export interface WeeklyReleaseSettingsRow { workspaceId: string; enabled: boolean; options: Record<string, any>; nextRunAt: Date | null }

export interface WeeklyReleaseStore {
  getSettings(workspaceId: string): Promise<WeeklyReleaseSettingsRow | null>;
  saveSettings(workspaceId: string, settings: WeeklyReleaseSettings, nextRunAt: Date | null, updatedBy: string | null): Promise<void>;
  /** Enabled settings (the poll's input). */
  enabledSettings(): Promise<WeeklyReleaseSettingsRow[]>;
  setNextRunAt(workspaceId: string, at: Date | null): Promise<void>;
  findRun(workspaceId: string, kind: string, weekKey: string): Promise<WeeklyReleaseRun | null>;
  /** false when the week already has a row (the unique key). */
  insertRun(run: WeeklyReleaseRun): Promise<boolean>;
  /** Optimistic: updates only while the row still has `expected` status and attempts. */
  updateRunIf(id: string, expected: Pick<WeeklyReleaseRun, "status" | "attempts">, patch: Partial<WeeklyReleaseRun>): Promise<boolean>;
  updateRun(id: string, patch: Partial<WeeklyReleaseRun>): Promise<void>;
  recentRuns(workspaceId: string, limit: number): Promise<WeeklyReleaseRun[]>;
  contentExists(contentId: string): Promise<boolean>;
  pendingPollJobs(): Promise<PendingPollJob[]>;
  insertPollJob(at: Date): Promise<void>;
  reschedulePollJob(id: string, at: Date): Promise<void>;
  removePollJobs(ids: string[]): Promise<void>;
  pruneCompletedPollJobs(before: Date): Promise<void>;
}

export type ClaimResult = { claimed: true; run: WeeklyReleaseRun } | { claimed: false; run: WeeklyReleaseRun | null; reason: Exclude<ClaimDecision, { claim: true }>["reason"] };

/** Take the week for one run: insert its row, or take over a row the rules allow (decideClaim). */
export async function claimWeeklyReleaseRun(store: WeeklyReleaseStore, input: { workspaceId: string; weekKey: string; startedBy: WeeklyReleaseStartedBy; now: Date; kind?: string }): Promise<ClaimResult> {
  const kind = input.kind || WEEKLY_RELEASE_KIND;
  for (let attempt = 0; attempt < 2; attempt++) {
    const existing = await store.findRun(input.workspaceId, kind, input.weekKey);
    if (!existing) {
      const run: WeeklyReleaseRun = {
        id: `wrr_${crypto.randomUUID().replace(/-/g, "").slice(0, 20)}`, workspaceId: input.workspaceId, kind, weekKey: input.weekKey,
        status: "running", startedBy: input.startedBy, attempts: 1, contentId: null, itemCount: 0, error: null, createdAt: input.now, updatedAt: input.now,
      };
      if (await store.insertRun(run)) return { claimed: true, run };
      continue; // another run inserted the week just now: decide on its row
    }
    const decision = decideClaim(existing, { startedBy: input.startedBy, now: input.now, contentExists: existing.contentId ? await store.contentExists(existing.contentId) : false });
    if (!decision.claim) return { claimed: false, run: existing, reason: decision.reason };
    const patch = { status: "running", startedBy: input.startedBy, attempts: existing.attempts + 1, error: null, updatedAt: input.now };
    if (await store.updateRunIf(existing.id, existing, patch)) return { claimed: true, run: { ...existing, ...patch } };
  }
  return { claimed: false, run: await store.findRun(input.workspaceId, kind, input.weekKey), reason: "busy" };
}

// --- the poll job ---------------------------------------------------------------------------------

/** Never schedule the next poll closer than this (a failing run cannot busy-loop). */
const MIN_POLL_GAP_MS = 30_000;

/** When the poll should run next: the earliest enabled next_run_at (not before now + 30 s); null = none. */
export function nextWeeklyPollAt(rows: Array<Pick<WeeklyReleaseSettingsRow, "enabled" | "nextRunAt">>, now: Date): Date | null {
  const times = rows.filter((row) => row.enabled && row.nextRunAt).map((row) => row.nextRunAt!.getTime());
  if (!times.length) return null;
  return new Date(Math.max(Math.min(...times), now.getTime() + MIN_POLL_GAP_MS));
}

/** Keep exactly one pending poll job, scheduled no later than `desiredAt` (the source monitors' rule). */
export async function ensureWeeklyReleasesPoll(store: WeeklyReleaseStore, desiredAt: Date): Promise<PollJobPlan> {
  const plan = planPollJobs(await store.pendingPollJobs(), desiredAt);
  if (plan.insert) await store.insertPollJob(desiredAt);
  if (plan.advance) await store.reschedulePollJob(plan.advance.id, plan.advance.at);
  if (plan.remove.length) await store.removePollJobs(plan.remove);
  return plan;
}

/** Resume the chain from the stored settings (worker start, settings saved, the page opened). */
export async function bootstrapWeeklyReleasesPoll(store: WeeklyReleaseStore = createWeeklyReleaseStore(), now = new Date()): Promise<Date | null> {
  const next = nextWeeklyPollAt(await store.enabledSettings(), now);
  if (next) await ensureWeeklyReleasesPoll(store, next);
  return next;
}

function isDuplicate(error: any): boolean {
  return error?.code === "ER_DUP_ENTRY" || error?.cause?.code === "ER_DUP_ENTRY";
}
const affectedRows = (result: any): number => Number(result?.[0]?.affectedRows ?? result?.affectedRows ?? 0);

export function createWeeklyReleaseStore(database = db): WeeklyReleaseStore {
  const settings = schema.weeklyReleaseSettings;
  const runs = schema.weeklyReleaseRuns;
  return {
    async getSettings(workspaceId) {
      const [row] = await database.select().from(settings).where(eq(settings.workspaceId, workspaceId)).limit(1);
      return row ? { workspaceId: row.workspaceId, enabled: row.enabled, options: row.options || {}, nextRunAt: row.nextRunAt } : null;
    },
    async saveSettings(workspaceId, value, nextRunAt, updatedBy) {
      const options = weeklyReleaseOptions(value);
      const now = new Date();
      await database.insert(settings).values({ workspaceId, enabled: value.enabled, options, nextRunAt, updatedBy, createdAt: now, updatedAt: now })
        .onDuplicateKeyUpdate({ set: { enabled: value.enabled, options, nextRunAt, updatedBy, updatedAt: now } });
    },
    async enabledSettings() {
      const rows = await database.select().from(settings).where(eq(settings.enabled, true));
      return rows.map((row) => ({ workspaceId: row.workspaceId, enabled: row.enabled, options: row.options || {}, nextRunAt: row.nextRunAt }));
    },
    async setNextRunAt(workspaceId, at) {
      await database.update(settings).set({ nextRunAt: at, updatedAt: new Date() }).where(eq(settings.workspaceId, workspaceId));
    },
    async findRun(workspaceId, kind, weekKey) {
      const [row] = await database.select().from(runs).where(and(eq(runs.workspaceId, workspaceId), eq(runs.kind, kind), eq(runs.weekKey, weekKey))).limit(1);
      return row ?? null;
    },
    async insertRun(run) {
      try {
        await database.insert(runs).values(run);
        return true;
      } catch (error) {
        if (isDuplicate(error)) return false;
        throw error;
      }
    },
    async updateRunIf(id, expected, patch) {
      const result = await database.update(runs).set(patch).where(and(eq(runs.id, id), eq(runs.status, expected.status), eq(runs.attempts, expected.attempts)));
      return affectedRows(result) > 0;
    },
    async updateRun(id, patch) {
      await database.update(runs).set({ ...patch, updatedAt: new Date() }).where(eq(runs.id, id));
    },
    async recentRuns(workspaceId, limit) {
      return database.select().from(runs).where(eq(runs.workspaceId, workspaceId)).orderBy(desc(runs.weekKey)).limit(limit);
    },
    async contentExists(contentId) {
      const [row] = await database.select({ id: schema.contents.id }).from(schema.contents).where(eq(schema.contents.id, contentId)).limit(1);
      return Boolean(row);
    },
    async pendingPollJobs() {
      return database.select({ id: schema.jobs.id, scheduledAt: schema.jobs.scheduledAt }).from(schema.jobs)
        .where(and(eq(schema.jobs.type, JobType.WEEKLY_RELEASES_POLL), eq(schema.jobs.status, JobStatus.PENDING)));
    },
    async insertPollJob(at) {
      await database.insert(schema.jobs).values({
        id: `job_${Date.now()}_${Math.random().toString(36).slice(2, 6)}`,
        type: JobType.WEEKLY_RELEASES_POLL,
        status: JobStatus.PENDING,
        payload: {},
        attempt: 0,
        // Each workspace's errors are caught inside the job; retries only cover database hiccups.
        maxAttempt: 3,
        scheduledAt: at,
        createdAt: new Date(),
      });
    },
    async reschedulePollJob(id, at) {
      await database.update(schema.jobs).set({ scheduledAt: at }).where(and(eq(schema.jobs.id, id), eq(schema.jobs.status, JobStatus.PENDING)));
    },
    async removePollJobs(ids) {
      if (!ids.length) return;
      await database.delete(schema.jobs).where(and(inArray(schema.jobs.id, ids), eq(schema.jobs.status, JobStatus.PENDING), eq(schema.jobs.type, JobType.WEEKLY_RELEASES_POLL)));
    },
    async pruneCompletedPollJobs(before) {
      await database.delete(schema.jobs).where(and(eq(schema.jobs.type, JobType.WEEKLY_RELEASES_POLL), eq(schema.jobs.status, JobStatus.COMPLETED), lt(schema.jobs.createdAt, before)));
    },
  };
}
