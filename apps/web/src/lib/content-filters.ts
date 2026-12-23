/**
 * Konten's Tanggal and Download filters in the words the UI uses (client-safe; the server turns
 * them into SQL in `$lib/server/content-list`).
 *
 * Tanggal: a preset (Hari ini, Kemarin, 7 / 30 hari terakhir), one day, or days from–to, counted
 * in WIB, by the day a content was made, rendered (a render finished), or downloaded.
 *   ?date=today|yesterday|7d|30d|YYYY-MM-DD   or   ?from=YYYY-MM-DD&to=YYYY-MM-DD (either end open)
 *   ?dateBy=created|rendered|downloaded (default created)
 * Presets stay presets in the URL, so a saved "Hari ini" link is still today tomorrow.
 *
 * Download: ?downloaded=ready (rendered, never downloaded, not posted: what is left to take out),
 * true, stale (downloaded, but the design changed or was rendered again since), false.
 *
 * "WIB" here means the app's time zone (APP_TIMEZONE, default Asia/Jakarta): every day function
 * takes it as its last argument, defaulting to appTimeZone().
 */
import { appTimeZone, dayInTimeZone, startOfDayInTimeZone } from "@ngomten/shared/src/timezone";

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

const DAY_MS = 86_400_000;

/** Today's (or that moment's) date in the app's zone (WIB by default), YYYY-MM-DD. */
export const wibDay = (at: Date = new Date(), timeZone: string = appTimeZone()) => dayInTimeZone(at, timeZone);
export const addDays = (day: string, days: number) => new Date(Date.parse(`${day}T00:00:00Z`) + days * DAY_MS).toISOString().slice(0, 10);
/** A real calendar day written YYYY-MM-DD (2026-02-30 is not). */
export function isDay(value: unknown): value is string {
  if (typeof value !== "string" || !/^\d{4}-\d{2}-\d{2}$/.test(value)) return false;
  const time = Date.parse(`${value}T00:00:00Z`);
  return !Number.isNaN(time) && new Date(time).toISOString().slice(0, 10) === value;
}
export const isDatePreset = (value: unknown): value is DatePreset => DATE_PRESETS.includes(value as DatePreset);
export const parseDateField = (value: string | null | undefined): DateField => (DATE_FIELDS.includes(value as DateField) ? (value as DateField) : "created");

export function presetRange(preset: DatePreset, now = new Date(), timeZone: string = appTimeZone()): { from: string; to: string } {
  const today = wibDay(now, timeZone);
  if (preset === "yesterday") return { from: addDays(today, -1), to: addDays(today, -1) };
  if (preset === "7d") return { from: addDays(today, -6), to: today };
  if (preset === "30d") return { from: addDays(today, -29), to: today };
  return { from: today, to: today };
}

/**
 * The URL's Tanggal filter, or null for any time. `error` when a value is there but is not a
 * preset or a day (the API answers 400; the page ignores it).
 */
export function parseDateFilter(params: { date?: string | null; from?: string | null; to?: string | null }, now = new Date(), timeZone: string = appTimeZone()): { filter: DateFilter | null; error?: string } {
  const date = params.date?.trim() || "";
  if (date) {
    if (isDatePreset(date)) return { filter: { key: date, ...presetRange(date, now, timeZone) } };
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

/** UTC instants for SQL: the start of `from` in the app's zone (WIB), and the start of the day after `to`. */
export function dateBounds(filter: Pick<DateFilter, "from" | "to">, timeZone: string = appTimeZone()): { start: Date | null; end: Date | null } {
  return {
    start: filter.from ? startOfDayInTimeZone(filter.from, timeZone) : null,
    end: filter.to ? startOfDayInTimeZone(addDays(filter.to, 1), timeZone) : null,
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
export const DATE_FIELD_LABEL: Record<DateField, string> = { created: "Tanggal dibuat", rendered: "Tanggal dirender", downloaded: "Tanggal di-download" };
export const DATE_FIELD_SHORT: Record<DateField, string> = { created: "dibuat", rendered: "dirender", downloaded: "di-download" };

const MONTHS = ["Jan", "Feb", "Mar", "Apr", "Mei", "Jun", "Jul", "Agu", "Sep", "Okt", "Nov", "Des"];
/** "5 Nov", or "5 Nov 2025" outside this year (WIB). */
export function shortDay(day: string, now = new Date(), timeZone: string = appTimeZone()): string {
  const [year, month, date] = day.split("-").map(Number);
  return `${date} ${MONTHS[month - 1]}${String(year) === wibDay(now, timeZone).slice(0, 4) ? "" : ` ${year}`}`;
}

/** "Hari ini", "5 Nov", "1–5 Nov", "Sejak 1 Nov", "Sampai 5 Nov". */
export function dateFilterLabel(filter: DateFilter, now = new Date(), timeZone: string = appTimeZone()): string {
  if (isDatePreset(filter.key)) return DATE_PRESET_LABEL[filter.key];
  const short = (day: string) => shortDay(day, now, timeZone);
  if (filter.from && filter.to) {
    if (filter.from === filter.to) return short(filter.from);
    const sameMonth = filter.from.slice(0, 7) === filter.to.slice(0, 7);
    return sameMonth ? `${Number(filter.from.slice(8))}–${short(filter.to)}` : `${short(filter.from)} – ${short(filter.to)}`;
  }
  return filter.from ? `Sejak ${short(filter.from)}` : `Sampai ${short(filter.to!)}`;
}

/** Download filter keys in the page (the URL says ?downloaded=ready|true|stale|false). */
export const DOWNLOAD_FILTERS = ["ready", "yes", "stale", "no"] as const;
export type DownloadFilterKey = (typeof DOWNLOAD_FILTERS)[number];
export const DOWNLOAD_FILTER_LABEL: Record<DownloadFilterKey, string> = {
  ready: "Dirender, belum di-download",
  yes: "Sudah di-download",
  stale: "Di-download, versi lama",
  no: "Belum di-download",
};
export const DOWNLOAD_FILTER_HINT: Record<DownloadFilterKey, string> = {
  ready: "Siap diambil: sudah dirender, belum di-download atau diposting.",
  yes: "Pernah di-download, dibagikan, atau ditandai.",
  stale: "Desainnya diubah atau dirender ulang setelah di-download.",
  no: "Semua tahap, termasuk draft.",
};
const DOWNLOAD_PARAM: Record<DownloadFilterKey, string> = { ready: "ready", yes: "true", stale: "stale", no: "false" };
export const downloadParam = (key: DownloadFilterKey) => DOWNLOAD_PARAM[key];

/** The choices of Konten's other filters: the panel, the removable chips and the page's URL share them. */
type Option = { key: string; label: string; hint?: string };
export const KIND_OPTIONS: Option[] = [
  { key: "all", label: "Semua jenis" },
  { key: "reel", label: "Reel" },
  { key: "carousel", label: "Carousel" },
  { key: "image", label: "Gambar" },
  { key: "recycle", label: "Siap daur ulang", hint: "Sudah dirender, lebih lama dari 30 hari." },
  { key: "incomplete", label: "Perlu dilengkapi", hint: "Masih teks contoh, belum ada judul, atau belum ada caption." },
  { key: "failed", label: "Render gagal" },
];
/** File (Hapus file / Buat ulang); combines with the download filter. */
export const FILES_OPTIONS: Option[] = [
  { key: "all", label: "Semua" },
  { key: "kept", label: "File masih ada", hint: "Media dan hasil render masih tersimpan." },
  { key: "purged", label: "File dihapus", hint: "File sudah dihapus; bisa dibuat ulang dari link-nya." },
];
/** Publikasi: went live, has a post waiting, or neither. */
export const POSTED_OPTIONS: Option[] = [
  { key: "all", label: "Semua" },
  { key: "yes", label: "Sudah dipublikasikan", hint: "Tayang lewat Ngomten atau ditandai sudah diposting, termasuk yang di Arsip." },
  { key: "scheduled", label: "Terjadwal", hint: "Ada post yang menunggu jadwal atau sedang dikirim." },
  { key: "no", label: "Belum dipublikasikan", hint: "Belum tayang dan belum dijadwalkan." },
];
/** Arsip: finished contents, out of the list by themselves. */
export const ARCHIVED_OPTIONS: Option[] = [
  { key: "hide", label: "Tanpa arsip", hint: "Kecuali saat mencari atau menyaring yang sudah dipublikasikan." },
  { key: "all", label: "Dengan arsip", hint: "Semua konten, yang di Arsip juga." },
  { key: "only", label: "Arsip saja", hint: "Yang sudah selesai dan dikeluarkan dari daftar." },
];
export const SORT_OPTIONS: Option[] = [
  { key: "newest", label: "Terbaru dibuat" },
  { key: "oldest", label: "Terlama dibuat" },
  { key: "updated", label: "Baru diperbarui" },
];
export const optionLabel = (options: Option[], key: string) => options.find((option) => option.key === key)?.label ?? key;
