/**
 * Konten's Tanggal and Unduhan filters in the words the UI uses (client-safe; the server turns
 * them into SQL in `$lib/server/content-list`).
 *
 * Tanggal: a preset (Hari ini, Kemarin, 7 / 30 hari terakhir), one day, or days from–to, counted
 * in WIB, by the day a content was made, rendered (a render finished), or downloaded.
 *   ?date=today|yesterday|7d|30d|YYYY-MM-DD   or   ?from=YYYY-MM-DD&to=YYYY-MM-DD (either end open)
 *   ?dateBy=created|rendered|downloaded (default created)
 * Presets stay presets in the URL, so a saved "Hari ini" link is still today tomorrow.
 *
 * Unduhan: ?downloaded=ready (rendered, never downloaded, not posted: what is left to take out),
 * true, stale (downloaded, but the design changed or was rendered again since), false.
 */
export const DATE_PRESETS = ["today", "yesterday", "7d", "30d"] as const;
export type DatePreset = (typeof DATE_PRESETS)[number];
export const DATE_FIELDS = ["created", "rendered", "downloaded"] as const;
export type DateField = (typeof DATE_FIELDS)[number];

export interface DateFilter {
  /** The preset, or "day" / "range" for picked dates. */
  key: DatePreset | "day" | "range";
  /** First and last day, inclusive, YYYY-MM-DD in WIB; null = open end. */
  from: string | null;
  to: string | null;
}

const WIB_OFFSET_MS = 7 * 3_600_000;
const DAY_MS = 86_400_000;

/** Today's (or that moment's) date in WIB, YYYY-MM-DD. */
export const wibDay = (at: Date = new Date()) => new Date(at.getTime() + WIB_OFFSET_MS).toISOString().slice(0, 10);
export const addDays = (day: string, days: number) => new Date(Date.parse(`${day}T00:00:00Z`) + days * DAY_MS).toISOString().slice(0, 10);
/** A real calendar day written YYYY-MM-DD (2026-02-30 is not). */
export function isDay(value: unknown): value is string {
  if (typeof value !== "string" || !/^\d{4}-\d{2}-\d{2}$/.test(value)) return false;
  const time = Date.parse(`${value}T00:00:00Z`);
  return !Number.isNaN(time) && new Date(time).toISOString().slice(0, 10) === value;
}
export const isDatePreset = (value: unknown): value is DatePreset => DATE_PRESETS.includes(value as DatePreset);
export const parseDateField = (value: string | null | undefined): DateField => (DATE_FIELDS.includes(value as DateField) ? (value as DateField) : "created");

export function presetRange(preset: DatePreset, now = new Date()): { from: string; to: string } {
  const today = wibDay(now);
  if (preset === "yesterday") return { from: addDays(today, -1), to: addDays(today, -1) };
  if (preset === "7d") return { from: addDays(today, -6), to: today };
  if (preset === "30d") return { from: addDays(today, -29), to: today };
  return { from: today, to: today };
}

/**
 * The URL's Tanggal filter, or null for any time. `error` when a value is there but is not a
 * preset or a day (the API answers 400; the page ignores it).
 */
export function parseDateFilter(params: { date?: string | null; from?: string | null; to?: string | null }, now = new Date()): { filter: DateFilter | null; error?: string } {
  const date = params.date?.trim() || "";
  if (date) {
    if (isDatePreset(date)) return { filter: { key: date, ...presetRange(date, now) } };
    if (isDay(date)) return { filter: { key: "day", from: date, to: date } };
    return { filter: null, error: `date harus ${DATE_PRESETS.join(", ")}, atau tanggal YYYY-MM-DD.` };
  }
  const rawFrom = params.from?.trim() || "";
  const rawTo = params.to?.trim() || "";
  if ((rawFrom && !isDay(rawFrom)) || (rawTo && !isDay(rawTo))) return { filter: null, error: "from dan to harus tanggal YYYY-MM-DD." };
  if (!rawFrom && !rawTo) return { filter: null };
  // Swapped ends still mean the days between them.
  const [from, to] = rawFrom && rawTo && rawFrom > rawTo ? [rawTo, rawFrom] : [rawFrom || null, rawTo || null];
  return { filter: { key: from && from === to ? "day" : "range", from, to } };
}

/** UTC instants for SQL: the start of `from` in WIB, and the start of the day after `to`. */
export function dateBounds(filter: Pick<DateFilter, "from" | "to">): { start: Date | null; end: Date | null } {
  return {
    start: filter.from ? new Date(Date.parse(`${filter.from}T00:00:00+07:00`)) : null,
    end: filter.to ? new Date(Date.parse(`${filter.to}T00:00:00+07:00`) + DAY_MS) : null,
  };
}

/** The URL params of a filter: date=<preset|day>, or from/to. */
export function dateParams(filter: DateFilter | null): Record<string, string> {
  if (!filter) return {};
  if (isDatePreset(filter.key)) return { date: filter.key };
  if (filter.key === "day" && filter.from) return { date: filter.from };
  return { ...(filter.from ? { from: filter.from } : {}), ...(filter.to ? { to: filter.to } : {}) };
}

export const DATE_PRESET_LABEL: Record<DatePreset, string> = { today: "Hari ini", yesterday: "Kemarin", "7d": "7 hari terakhir", "30d": "30 hari terakhir" };
/** "Tanggal dibuat" … in the menu; "dirender" after the date on the button. */
export const DATE_FIELD_LABEL: Record<DateField, string> = { created: "Tanggal dibuat", rendered: "Tanggal dirender", downloaded: "Tanggal diunduh" };
export const DATE_FIELD_SHORT: Record<DateField, string> = { created: "dibuat", rendered: "dirender", downloaded: "diunduh" };

const MONTHS = ["Jan", "Feb", "Mar", "Apr", "Mei", "Jun", "Jul", "Agu", "Sep", "Okt", "Nov", "Des"];
/** "5 Nov", or "5 Nov 2025" outside this year (WIB). */
export function shortDay(day: string, now = new Date()): string {
  const [year, month, date] = day.split("-").map(Number);
  return `${date} ${MONTHS[month - 1]}${String(year) === wibDay(now).slice(0, 4) ? "" : ` ${year}`}`;
}

/** "Hari ini", "5 Nov", "1–5 Nov", "Sejak 1 Nov", "Sampai 5 Nov". */
export function dateFilterLabel(filter: DateFilter, now = new Date()): string {
  if (isDatePreset(filter.key)) return DATE_PRESET_LABEL[filter.key];
  if (filter.from && filter.to) {
    if (filter.from === filter.to) return shortDay(filter.from, now);
    const sameMonth = filter.from.slice(0, 7) === filter.to.slice(0, 7);
    return sameMonth ? `${Number(filter.from.slice(8))}–${shortDay(filter.to, now)}` : `${shortDay(filter.from, now)} – ${shortDay(filter.to, now)}`;
  }
  return filter.from ? `Sejak ${shortDay(filter.from, now)}` : `Sampai ${shortDay(filter.to!, now)}`;
}

/** Unduhan filter keys in the page (the URL says ?downloaded=ready|true|stale|false). */
export const DOWNLOAD_FILTERS = ["ready", "yes", "stale", "no"] as const;
export type DownloadFilterKey = (typeof DOWNLOAD_FILTERS)[number];
export const DOWNLOAD_FILTER_LABEL: Record<DownloadFilterKey, string> = {
  ready: "Dirender, belum diunduh",
  yes: "Sudah diunduh",
  stale: "Diunduh, versi lama",
  no: "Belum diunduh",
};
export const DOWNLOAD_FILTER_HINT: Record<DownloadFilterKey, string> = {
  ready: "Siap diambil: sudah dirender, belum diunduh atau diposting.",
  yes: "Pernah diunduh, dibagikan, atau ditandai.",
  stale: "Desainnya diubah atau dirender ulang setelah diunduh.",
  no: "Semua tahap, termasuk draft.",
};
const DOWNLOAD_PARAM: Record<DownloadFilterKey, string> = { ready: "ready", yes: "true", stale: "stale", no: "false" };
export const downloadParam = (key: DownloadFilterKey) => DOWNLOAD_PARAM[key];
