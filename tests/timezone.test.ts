import { afterEach, describe, expect, it } from "bun:test";
import {
  DEFAULT_TIME_ZONE,
  appTimeZone,
  dayInTimeZone,
  fromWallTime,
  isTimeZone,
  offsetString,
  setAppTimeZone,
  startOfDayInTimeZone,
  timeZoneLabel,
  timeZoneOffsetMinutes,
  toWallTime,
} from "../packages/shared/src/timezone";
import { dateBounds, wibDay } from "../apps/web/src/lib/content-filters";
import { formatPublicationTime } from "../apps/web/src/lib/publication-summary";
import { nextWeeklyRunAt, weekWindowWib } from "../packages/content-engine/src/weekly-releases";

// APP_TIMEZONE (16 Dec 2026): unset = Asia/Jakarta and "WIB", as before; any IANA zone otherwise.
afterEach(() => setAppTimeZone(null));

describe("appTimeZone", () => {
  it("falls back to Asia/Jakarta when unset, empty or not a zone", () => {
    expect(DEFAULT_TIME_ZONE).toBe("Asia/Jakarta");
    expect(appTimeZone({})).toBe("Asia/Jakarta");
    expect(appTimeZone({ APP_TIMEZONE: "" })).toBe("Asia/Jakarta");
    expect(appTimeZone({ APP_TIMEZONE: "   " })).toBe("Asia/Jakarta");
    expect(appTimeZone({ APP_TIMEZONE: "WIB" })).toBe("Asia/Jakarta");
    expect(appTimeZone({ APP_TIMEZONE: "Mars/Olympus_Mons" })).toBe("Asia/Jakarta");
  });
  it("takes a real IANA zone (trimmed)", () => {
    expect(appTimeZone({ APP_TIMEZONE: "Europe/Amsterdam" })).toBe("Europe/Amsterdam");
    expect(appTimeZone({ APP_TIMEZONE: " America/New_York " })).toBe("America/New_York");
    expect(appTimeZone({ APP_TIMEZONE: "UTC" })).toBe("UTC");
  });
  it("answers with the zone set for the browser, when no env is given", () => {
    setAppTimeZone("Europe/Amsterdam");
    expect(appTimeZone()).toBe("Europe/Amsterdam");
    expect(appTimeZone({})).toBe("Asia/Jakarta");
    setAppTimeZone("nope");
    expect(appTimeZone({ APP_TIMEZONE: "Asia/Tokyo" })).toBe("Asia/Tokyo");
  });
  it("tells zones from other text", () => {
    expect(isTimeZone("Asia/Jakarta")).toBe(true);
    expect(isTimeZone("")).toBe(false);
    expect(isTimeZone(null)).toBe(false);
    expect(isTimeZone("Not/AZone")).toBe(false);
  });
});

describe("offsets", () => {
  it("Jakarta is +07:00 all year", () => {
    expect(timeZoneOffsetMinutes("Asia/Jakarta", new Date("2026-01-15T12:00:00Z"))).toBe(420);
    expect(timeZoneOffsetMinutes("Asia/Jakarta", new Date("2026-07-15T12:00:00Z"))).toBe(420);
    expect(offsetString(420)).toBe("+07:00");
  });
  it("Amsterdam follows daylight saving: 60 in winter, 120 in summer", () => {
    expect(timeZoneOffsetMinutes("Europe/Amsterdam", new Date("2026-01-15T12:00:00Z"))).toBe(60);
    expect(timeZoneOffsetMinutes("Europe/Amsterdam", new Date("2026-07-15T12:00:00Z"))).toBe(120);
    // 29 Mar 2026, 01:00 UTC: clocks jump from 02:00 to 03:00.
    expect(timeZoneOffsetMinutes("Europe/Amsterdam", new Date("2026-03-29T00:59:59Z"))).toBe(60);
    expect(timeZoneOffsetMinutes("Europe/Amsterdam", new Date("2026-03-29T01:00:00Z"))).toBe(120);
  });
  it("writes negative and half-hour offsets", () => {
    expect(timeZoneOffsetMinutes("America/New_York", new Date("2026-01-15T12:00:00Z"))).toBe(-300);
    expect(offsetString(-300)).toBe("-05:00");
    expect(timeZoneOffsetMinutes("Asia/Kolkata", new Date("2026-01-15T12:00:00Z"))).toBe(330);
    expect(offsetString(330)).toBe("+05:30");
  });
});

describe("labels", () => {
  it("names Indonesian zones the Indonesian way", () => {
    expect(timeZoneLabel("Asia/Jakarta")).toBe("WIB");
    expect(timeZoneLabel("Asia/Makassar")).toBe("WITA");
    expect(timeZoneLabel("Asia/Jayapura")).toBe("WIT");
  });
  it("uses the short Intl name elsewhere", () => {
    const label = timeZoneLabel("Europe/Amsterdam", new Date("2026-01-15T12:00:00Z"));
    expect(label.length).toBeGreaterThan(0);
    expect(label).not.toBe("WIB");
    expect(timeZoneLabel("UTC")).toMatch(/UTC|GMT/);
  });
});

describe("days in a zone", () => {
  it("Jakarta's day turns at 17.00 UTC", () => {
    expect(dayInTimeZone(new Date("2026-11-06T16:59:00Z"), "Asia/Jakarta")).toBe("2026-11-06");
    expect(dayInTimeZone(new Date("2026-11-06T17:00:00Z"), "Asia/Jakarta")).toBe("2026-11-07");
    expect(startOfDayInTimeZone("2026-11-07", "Asia/Jakarta").toISOString()).toBe("2026-11-06T17:00:00.000Z");
  });
  it("Amsterdam's day starts at 23.00 UTC in winter and 22.00 UTC in summer", () => {
    expect(startOfDayInTimeZone("2026-01-15", "Europe/Amsterdam").toISOString()).toBe("2026-01-14T23:00:00.000Z");
    expect(startOfDayInTimeZone("2026-07-15", "Europe/Amsterdam").toISOString()).toBe("2026-07-14T22:00:00.000Z");
    // The day clocks go forward still starts at 00.00 winter time.
    expect(startOfDayInTimeZone("2026-03-29", "Europe/Amsterdam").toISOString()).toBe("2026-03-28T23:00:00.000Z");
    expect(dayInTimeZone(new Date("2026-07-14T21:59:00Z"), "Europe/Amsterdam")).toBe("2026-07-14");
    expect(dayInTimeZone(new Date("2026-07-14T22:00:00Z"), "Europe/Amsterdam")).toBe("2026-07-15");
  });
  it("wall times go both ways, a spring-forward gap lands after the gap", () => {
    const at = new Date("2026-07-15T10:30:00Z");
    expect(new Date(toWallTime(at, "Europe/Amsterdam")).toISOString()).toBe("2026-07-15T12:30:00.000Z");
    expect(fromWallTime(Date.UTC(2026, 6, 15, 12, 30), "Europe/Amsterdam").toISOString()).toBe(at.toISOString());
    // 02:30 on 29 Mar 2026 does not exist in Amsterdam: 03:30 summer time = 01:30 UTC.
    expect(fromWallTime(Date.UTC(2026, 2, 29, 2, 30), "Europe/Amsterdam").toISOString()).toBe("2026-03-29T01:30:00.000Z");
    // 02:30 on 25 Oct 2026 happens twice: the first one (summer time, 00:30 UTC).
    expect(fromWallTime(Date.UTC(2026, 9, 25, 2, 30), "Europe/Amsterdam").toISOString()).toBe("2026-10-25T00:30:00.000Z");
  });
});

describe("callers take the zone", () => {
  it("Konten's Tanggal counts days in the given zone", () => {
    expect(wibDay(new Date("2026-11-06T23:30:00Z"), "Europe/Amsterdam")).toBe("2026-11-07");
    expect(dateBounds({ from: "2026-11-07", to: "2026-11-07" }, "Europe/Amsterdam")).toEqual({ start: new Date("2026-11-06T23:00:00Z"), end: new Date("2026-11-07T23:00:00Z") });
    expect(dateBounds({ from: "2026-11-07", to: "2026-11-07" }, "Asia/Jakarta")).toEqual({ start: new Date("2026-11-06T17:00:00Z"), end: new Date("2026-11-07T17:00:00Z") });
  });
  it("publication times follow the zone", () => {
    const now = new Date("2026-10-28T15:00:00Z");
    expect(formatPublicationTime("2026-10-28T12:40:00Z", now, { today: true, timeZone: "Asia/Jakarta" })).toBe("19.40");
    expect(formatPublicationTime("2026-10-28T12:40:00Z", now, { today: true, timeZone: "Europe/Amsterdam" })).toBe("13.40");
  });
  it("Rilis minggu ini: the week and the next run in the given zone", () => {
    // Monday 26 Oct 2026, 00:00 in Amsterdam (winter time from 25 Oct) = 25 Oct 23:00 UTC.
    const week = weekWindowWib(new Date("2026-10-28T10:00:00Z"), "Europe/Amsterdam");
    expect(week.weekKey).toBe("2026-10-26");
    expect(week.from.toISOString()).toBe("2026-10-25T23:00:00.000Z");
    expect(weekWindowWib(new Date("2026-10-28T10:00:00Z"), "Asia/Jakarta").from.toISOString()).toBe("2026-10-25T17:00:00.000Z");
    // Monday 07:00 Amsterdam, asked on Sunday 25 Oct (the day clocks go back).
    expect(nextWeeklyRunAt({ weekday: 1, time: "07:00" }, new Date("2026-10-25T12:00:00Z"), "Europe/Amsterdam").toISOString()).toBe("2026-10-26T06:00:00.000Z");
  });
});
