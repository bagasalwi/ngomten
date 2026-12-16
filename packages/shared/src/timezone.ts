/**
 * The app's time zone: the day a filter counts, the clock a schedule runs on, the times the UI shows.
 *
 * Self-hosters set APP_TIMEZONE to an IANA name ("Europe/Amsterdam", "America/New_York"); unset or
 * not a real zone means Asia/Jakarta, shown as "WIB". Everything goes through Intl, so zones with
 * daylight saving get the right offset for each instant.
 *
 * Browser code cannot read the server's environment: the root layout sends `timeZone` and
 * `timeZoneLabel` in its page data, and components pass `page.data.timeZone` on. Shared modules
 * that also run in the browser take the zone as an argument; their default (appTimeZone()) is the
 * zone set with setAppTimeZone(), else Asia/Jakarta.
 */
export const DEFAULT_TIME_ZONE = "Asia/Jakarta";

const formatters = new Map<string, Intl.DateTimeFormat>();
/** Year … second of an instant as seen in `timeZone`. */
function partsFormatter(timeZone: string): Intl.DateTimeFormat {
  let formatter = formatters.get(timeZone);
  if (!formatter) {
    formatter = new Intl.DateTimeFormat("en-US", {
      timeZone, hourCycle: "h23", year: "numeric", month: "2-digit", day: "2-digit", hour: "2-digit", minute: "2-digit", second: "2-digit",
    });
    formatters.set(timeZone, formatter);
  }
  return formatter;
}

/** True for a zone Intl knows ("Asia/Jakarta", "UTC"); false for "", "WIB", "Mars/Base". */
export function isTimeZone(value: unknown): value is string {
  if (typeof value !== "string" || !value.trim()) return false;
  try {
    new Intl.DateTimeFormat("en-US", { timeZone: value.trim() });
    return true;
  } catch {
    return false;
  }
}

let override: string | null = null;
/** Sets the zone appTimeZone() answers with (the browser, from page data); null clears it. */
export function setAppTimeZone(timeZone: string | null | undefined): void {
  override = timeZone && isTimeZone(timeZone) ? timeZone.trim() : null;
}

/** APP_TIMEZONE when it is a real IANA zone, else Asia/Jakarta. Safe in the browser. */
export function appTimeZone(env?: Record<string, string | undefined>): string {
  if (!env && override) return override;
  const source = env ?? (typeof process !== "undefined" && process?.env ? process.env : undefined);
  const value = source?.APP_TIMEZONE?.trim();
  return value && isTimeZone(value) ? value : DEFAULT_TIME_ZONE;
}

/** The zone's offset from UTC at that instant, in minutes: 420 for Jakarta, 60 / 120 for Amsterdam. */
export function timeZoneOffsetMinutes(timeZone: string, date: Date | number = new Date()): number {
  const time = typeof date === "number" ? date : date.getTime();
  return Math.round((toWallTime(time, timeZone) - Math.floor(time / 1000) * 1000) / 60_000);
}

/** "+07:00", "-05:00", "+05:30" for an offset in minutes. */
export function offsetString(minutes: number): string {
  const sign = minutes < 0 ? "-" : "+";
  const abs = Math.abs(minutes);
  return `${sign}${String(Math.floor(abs / 60)).padStart(2, "0")}:${String(abs % 60).padStart(2, "0")}`;
}

/**
 * The wall clock in `timeZone` at that instant, written as UTC milliseconds (whole seconds): read it
 * back with getUTCFullYear(), getUTCHours() … For Jakarta it is the instant plus seven hours.
 */
export function toWallTime(date: Date | number, timeZone: string): number {
  const time = typeof date === "number" ? date : date.getTime();
  const parts: Record<string, number> = {};
  for (const part of partsFormatter(timeZone).formatToParts(new Date(time))) {
    if (part.type !== "literal") parts[part.type] = Number(part.value);
  }
  return Date.UTC(parts.year, parts.month - 1, parts.day, parts.hour === 24 ? 0 : parts.hour, parts.minute, parts.second);
}

/**
 * The instant at which the wall clock in `timeZone` reads `wallTime` (UTC milliseconds, as from
 * toWallTime or Date.UTC). In a spring-forward gap it lands after the gap; in a repeated hour, on
 * the first one.
 */
export function fromWallTime(wallTime: number, timeZone: string): Date {
  // Offset changes are at most a day apart from any wall time, so the offsets a day before and a
  // day after cover both sides of one.
  const DAY = 86_400_000;
  const candidates = [...new Set([wallTime - DAY, wallTime + DAY].map((probe) => wallTime - timeZoneOffsetMinutes(timeZone, probe) * 60_000))];
  const wanted = Math.floor(wallTime / 1000) * 1000;
  const exact = candidates.filter((time) => toWallTime(time, timeZone) === wanted);
  // A real wall time: the first instant showing it. In a gap: the later candidate (after the gap).
  return new Date(exact.length ? Math.min(...exact) : Math.max(...candidates));
}

/** The date in `timeZone` at that instant, YYYY-MM-DD. */
export function dayInTimeZone(date: Date | number = new Date(), timeZone: string = appTimeZone()): string {
  return new Date(toWallTime(date, timeZone)).toISOString().slice(0, 10);
}

/** The instant a day (YYYY-MM-DD) starts in `timeZone`: "2026-11-07" in Jakarta = 2026-11-06T17:00Z. */
export function startOfDayInTimeZone(day: string, timeZone: string = appTimeZone()): Date {
  return fromWallTime(Date.parse(`${day}T00:00:00Z`), timeZone);
}

/** Zones whose Indonesian names people use instead of the Intl abbreviation. */
const ZONE_LABELS: Record<string, string> = {
  "Asia/Jakarta": "WIB",
  "Asia/Pontianak": "WIB",
  "Asia/Makassar": "WITA",
  "Asia/Ujung_Pandang": "WITA",
  "Asia/Jayapura": "WIT",
};

/** "WIB" for Jakarta (WITA, WIT for Makassar, Jayapura), else the short name ("CET", "GMT+1") or the zone id. */
export function timeZoneLabel(timeZone: string = appTimeZone(), date: Date | number = new Date()): string {
  if (ZONE_LABELS[timeZone]) return ZONE_LABELS[timeZone];
  try {
    const name = new Intl.DateTimeFormat("id-ID", { timeZone, timeZoneName: "short" })
      .formatToParts(typeof date === "number" ? new Date(date) : date)
      .find((part) => part.type === "timeZoneName")?.value;
    return name || timeZone;
  } catch {
    return timeZone;
  }
}
