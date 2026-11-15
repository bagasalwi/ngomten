import { describe, expect, test } from "bun:test";
import { windowEnd, withEnd, withStart, withUntilEnd } from "../apps/web/src/lib/time-window";

describe("Mulai–Selesai: one way to give a time on the video", () => {
  test("the end is the start plus the length; an open end shows what unticking would give", () => {
    expect(windowEnd({ start: 2, duration: 3 }, 5)).toBe(5);
    expect(windowEnd({ start: 2.5, duration: null }, 5)).toBe(7.5);
    expect(windowEnd({ start: 0.1, duration: 0.2 }, 5)).toBe(0.3);
  });

  test("a new end keeps the start; it is never before the start", () => {
    expect(withEnd({ start: 2, duration: 3 }, 9)).toEqual({ start: 2, duration: 7 });
    expect(withEnd({ start: 2, duration: 3 }, 1)).toEqual({ start: 2, duration: 0.1 });
    expect(withEnd({ start: 2, duration: 3 }, 500)).toEqual({ start: 2, duration: 178 });
  });

  test("a new start keeps the end, so the length follows", () => {
    expect(withStart({ start: 2, duration: 3 }, 4)).toEqual({ start: 4, duration: 1 });
    expect(withStart({ start: 2, duration: 3 }, 0)).toEqual({ start: 0, duration: 5 });
  });

  test("a start at or past the end leaves the shortest window from there", () => {
    expect(withStart({ start: 2, duration: 3 }, 6)).toEqual({ start: 6, duration: 0.1 });
  });

  test("an open end stays open when the start moves", () => {
    expect(withStart({ start: 2, duration: null }, 4.26)).toEqual({ start: 4.3, duration: null });
    expect(withStart({ start: 2, duration: null }, -3)).toEqual({ start: 0, duration: null });
  });

  test("Sampai akhir video opens the end; unticking gives the usual length", () => {
    expect(withUntilEnd({ start: 2, duration: 3 }, true, 5)).toEqual({ start: 2, duration: null });
    expect(withUntilEnd({ start: 2, duration: null }, false, 5)).toEqual({ start: 2, duration: 5 });
  });
});
