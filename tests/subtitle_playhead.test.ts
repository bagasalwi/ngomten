/**
 * Subtitle rows that follow the playhead (12 Nov 2026, audit item 17), as lyric rows do: a new
 * row starts where the video is, not after the last row.
 */
import { describe, expect, test } from "bun:test";
import { insertSubtitleLine, setLineTime } from "../apps/web/src/lib/subtitles";

const lines = [{ start: 0, end: 2, text: "satu" }, { start: 4, end: 6, text: "dua" }, { start: 9, end: 11, text: "tiga" }];

describe("tambah baris subtitle di posisi putar", () => {
  test("the new row starts at the playhead and sits in time order", () => {
    const next = insertSubtitleLine(lines, 7.26);
    expect(next.index).toBe(2);
    expect(next.lines.map((line) => line.start)).toEqual([0, 4, 7.3, 9]);
    // Two seconds long, but never into the next row.
    expect(next.lines[2]).toEqual({ start: 7.3, end: 9, text: "Teks subtitle" });
    expect(insertSubtitleLine(lines, 12).lines[3]).toEqual({ start: 12, end: 14, text: "Teks subtitle" });
  });

  test("the rows' own seconds are before the shift of \"Geser semua waktu\"", () => {
    // Shown half a second late: the playhead at 7.5 is the rows' 7.0.
    expect(insertSubtitleLine(lines, 7.5, 0.5).lines[2].start).toBe(7);
    expect(insertSubtitleLine(lines, 0.2, 0.5).lines[0].start).toBe(0);
  });

  test("inside a row: it starts when that row ends", () => {
    const next = insertSubtitleLine(lines, 4.5);
    expect(next.lines[2]).toEqual({ start: 6, end: 8, text: "Teks subtitle" });
    expect(next.index).toBe(2);
  });

  test("without a playhead: after the last row, as before", () => {
    expect(insertSubtitleLine(lines, null).lines[3]).toEqual({ start: 11, end: 13, text: "Teks subtitle" });
    expect(insertSubtitleLine([], null).lines).toEqual([{ start: 0, end: 2, text: "Teks subtitle" }]);
  });
});

describe("Mulai dan Selesai sebuah baris", () => {
  const rows = [{ start: 1, end: 3, text: "satu", words: [{ start: 1, end: 3, text: "satu" }] }, { start: 4, end: 6, text: "dua" }];

  test("a time inside the row changes only that time", () => {
    expect(setLineTime(rows, 0, "start", 1.256)[0]).toEqual({ ...rows[0], start: 1.26 });
    expect(setLineTime(rows, 0, "end", 2.5)[0]).toEqual({ ...rows[0], end: 2.5 });
    expect(setLineTime(rows, 0, "end", 2.5)[1]).toBe(rows[1]);
  });

  test("a row never ends before it starts: the end follows a later start, an earlier end stops at the start", () => {
    // A row that ends before it starts was dropped from the video without a word.
    expect(setLineTime(rows, 0, "start", 5)[0]).toMatchObject({ start: 5, end: 5.1 });
    expect(setLineTime(rows, 0, "end", 0.4)[0]).toMatchObject({ start: 1, end: 1.1 });
    expect(setLineTime([{ start: 0.7, end: 0.9, text: "x" }], 0, "end", 0)[0]).toMatchObject({ start: 0.7, end: 0.8 });
  });

  test("no number, no change", () => {
    expect(setLineTime(rows, 0, "start", Number.NaN)).toBe(rows);
  });
});
