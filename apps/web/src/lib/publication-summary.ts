/**
 * Where a content (or one output) stands on social media, in the words the UI uses: Konten's
 * Status ("Tayang", Instagram (manual)) and the editor's badge ("Tayang di Instagram (manual)",
 * "Terjadwal 19.00 · Instagram"). Client-safe: the server summary
 * (`$lib/server/content-publications`) and the pages share it.
 */
import { appTimeZone } from "@ngomten/shared/src/timezone";

/** StatusBadge tones (kept here so the server can use this module without Svelte files). */
export type StatusTone = "neutral" | "info" | "success" | "warning" | "danger";

export interface PublicationSummary {
  /** Posts that went live, and the latest time one did. */
  published: number;
  lastPublishedAt: string | null;
  /** Posts waiting for their time, the next one and its platform. */
  scheduled: number;
  nextScheduledAt: string | null;
  nextScheduledPlatform: string | null;
  failed: number;
  /** Platforms with a live post, in the order they appear. */
  platforms: string[];
  /** Of those, the ones only marked by hand ("Tandai sudah diposting"). */
  manual: string[];
}

export interface PublicationRowLike {
  contentId?: string | null;
  platform: string;
  status: string;
  scheduledAt: Date | string | null;
  publishedAt: Date | string | null;
  /** publications.settings: `{ manual: true }` for a mark made by hand (JSON text from MariaDB). */
  settings?: unknown;
}

const PUBLISHED = new Set(["published", "success", "posted"]);
const WAITING = new Set(["pending", "scheduled", "queued", "publishing", "processing"]);
const FAILED = new Set(["failed", "error", "needs_action"]);
const iso = (value: Date | string | null | undefined) => (value ? new Date(value).toISOString() : null);

function settingsOf(value: unknown): Record<string, unknown> {
  if (typeof value === "string") {
    try { value = JSON.parse(value); } catch { return {}; }
  }
  return value && typeof value === "object" && !Array.isArray(value) ? (value as Record<string, unknown>) : {};
}

/** A publication recorded with "Tandai sudah diposting" (no account, posted by hand). */
export function isManualPublication(row: { settings?: unknown }): boolean {
  return settingsOf(row.settings).manual === true;
}

const emptySummary = (): PublicationSummary => ({ published: 0, lastPublishedAt: null, scheduled: 0, nextScheduledAt: null, nextScheduledPlatform: null, failed: 0, platforms: [], manual: [] });

function add(summary: PublicationSummary, row: PublicationRowLike, manualOnly: Map<string, boolean>) {
  const status = row.status.toLowerCase();
  if (PUBLISHED.has(status)) {
    summary.published++;
    const at = iso(row.publishedAt);
    if (at && (!summary.lastPublishedAt || at > summary.lastPublishedAt)) summary.lastPublishedAt = at;
    if (!summary.platforms.includes(row.platform)) summary.platforms.push(row.platform);
    manualOnly.set(row.platform, (manualOnly.get(row.platform) ?? true) && isManualPublication(row));
  } else if (WAITING.has(status)) {
    summary.scheduled++;
    const at = iso(row.scheduledAt);
    if (at && (!summary.nextScheduledAt || at < summary.nextScheduledAt)) { summary.nextScheduledAt = at; summary.nextScheduledPlatform = row.platform; }
    if (!summary.nextScheduledPlatform) summary.nextScheduledPlatform = row.platform;
  } else if (FAILED.has(status)) summary.failed++;
}

/** One summary per key (the content by default); rows without a key are left out. */
export function summarizePublications(rows: PublicationRowLike[], keyOf: (row: PublicationRowLike) => string | null | undefined = (row) => row.contentId): Map<string, PublicationSummary> {
  const result = new Map<string, PublicationSummary>();
  const manual = new Map<string, Map<string, boolean>>();
  for (const row of rows) {
    const key = keyOf(row);
    if (!key) continue;
    const summary = result.get(key) ?? emptySummary();
    const manualOnly = manual.get(key) ?? new Map<string, boolean>();
    add(summary, row, manualOnly);
    result.set(key, summary);
    manual.set(key, manualOnly);
  }
  for (const [key, summary] of result) summary.manual = summary.platforms.filter((platform) => manual.get(key)?.get(platform));
  return result;
}

/** The summary of one group of rows (an output's), or null without any. */
export function summarizeRows(rows: PublicationRowLike[]): PublicationSummary | null {
  return summarizePublications(rows, () => "all").get("all") ?? null;
}

export const PLATFORM_NAME: Record<string, string> = { instagram: "Instagram", facebook: "Facebook", tiktok: "TikTok", youtube: "YouTube", x: "X", threads: "Threads" };
/** Short names for the editor's badge. */
export const PLATFORM_SHORT: Record<string, string> = { instagram: "IG", facebook: "FB", tiktok: "TikTok", youtube: "YouTube", x: "X", threads: "Threads" };
const dayOf = (date: Date, timeZone: string) => date.toLocaleDateString("en-CA", { timeZone });

/**
 * "19.40" today (with `today`), "28 Okt 19.40" this year, "28 Okt 2025 19.40" before (in the app's
 * zone, WIB by default, as DESIGN.md §9 writes times).
 */
export function formatPublicationTime(value: string | Date, now = new Date(), { today = false, timeZone = appTimeZone() }: { today?: boolean; timeZone?: string } = {}): string {
  const date = new Date(value);
  const time = date.toLocaleTimeString("id-ID", { hour: "2-digit", minute: "2-digit", timeZone });
  if (today && dayOf(date, timeZone) === dayOf(now, timeZone)) return time;
  const sameYear = date.toLocaleDateString("en-CA", { year: "numeric", timeZone }) === now.toLocaleDateString("en-CA", { year: "numeric", timeZone });
  const day = date.toLocaleDateString("id-ID", { day: "numeric", month: "short", ...(sameYear ? {} : { year: "numeric" }), timeZone });
  return `${day} ${time}`;
}

const platformList = (summary: PublicationSummary) => summary.platforms
  .map((platform) => `${PLATFORM_NAME[platform] || platform}${summary.manual.includes(platform) ? " (manual)" : ""}`).join(", ");

/** Konten's Publikasi column: live wins over scheduled over failed. */
export function publicationState(summary: PublicationSummary | null | undefined, now = new Date(), timeZone: string = appTimeZone()): { tone: StatusTone; label: string; detail: string } | null {
  if (!summary) return null;
  if (summary.published) return { tone: "success", label: "Tayang", detail: [platformList(summary), summary.lastPublishedAt ? formatPublicationTime(summary.lastPublishedAt, now, { timeZone }) : ""].filter(Boolean).join(" · ") };
  if (summary.scheduled) return { tone: "info", label: "Terjadwal", detail: summary.nextScheduledAt ? formatPublicationTime(summary.nextScheduledAt, now, { timeZone }) : `${summary.scheduled} antre` };
  if (summary.failed) return { tone: "danger", label: "Gagal", detail: `${summary.failed} posting gagal` };
  return null;
}

/** The editor's badge under the title: "Tayang di Facebook, Instagram" (when, in its title), "Terjadwal 19.00 · Instagram". */
export function publicationBadge(summary: PublicationSummary | null | undefined, now = new Date(), timeZone: string = appTimeZone()): { tone: StatusTone; label: string; /** Where the line under the title is narrow (a phone, a tablet). */ short?: string; title: string } | null {
  if (!summary) return null;
  if (summary.published) {
    const at = summary.lastPublishedAt ? formatPublicationTime(summary.lastPublishedAt, now, { today: true, timeZone }) : "";
    return { tone: "success", label: `Tayang di ${platformList(summary)}`, short: `Tayang di ${summary.platforms.map((platform) => PLATFORM_SHORT[platform] || platform).join(", ")}`, title: at ? `Terakhir tayang ${at}` : "Sudah tayang" };
  }
  if (summary.scheduled) {
    const at = summary.nextScheduledAt ? ` ${formatPublicationTime(summary.nextScheduledAt, now, { today: true, timeZone })}` : "";
    const where = summary.nextScheduledPlatform ? ` · ${PLATFORM_NAME[summary.nextScheduledPlatform] || summary.nextScheduledPlatform}` : "";
    return { tone: "info", label: `Terjadwal${at}${where}`, title: `${summary.scheduled} post menunggu jadwal` };
  }
  if (summary.failed) return { tone: "danger", label: "Gagal tayang", title: `${summary.failed} posting gagal. Lihat di Publikasi.` };
  return null;
}
