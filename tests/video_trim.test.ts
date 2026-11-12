/**
 * Potong video outside Reels Card (12 Nov 2026, audit item 19): Classic White Reels, the template
 * of two reels in three, could not cut its source video. The kept part is read from the same two
 * keys Reels Card uses (mediaTrimStart, mediaTrimEnd), by the editor's preview and by the render.
 */
import { describe, expect, test } from "bun:test";
import { videoTrimInputArgs, videoTrimOutputArgs, videoTrimRange } from "../packages/template-engine/src/video-trim";

describe("potong video: bagian yang dipakai", () => {
  test("no trim: the whole video", () => {
    expect(videoTrimRange({}, 89.4)).toEqual({ start: 0, end: 89.4, duration: 89.4, trimmed: false });
    expect(videoTrimRange(null, 12)).toEqual({ start: 0, end: 12, duration: 12, trimmed: false });
    expect(videoTrimRange({ mediaTrimStart: 0, mediaTrimEnd: null }, 12).trimmed).toBe(false);
    // A length that is not a round number (89.443265 s) is still the whole video.
    expect(videoTrimRange({}, 89.443265)).toMatchObject({ start: 0, trimmed: false });
    expect(videoTrimRange({ mediaTrimEnd: 89.443265 }, 89.443265).trimmed).toBe(false);
    expect(videoTrimRange({ mediaTrimEnd: 89.4 }, 89.443265).trimmed).toBe(true);
  });

  test("from a second, to a second, or both", () => {
    expect(videoTrimRange({ mediaTrimStart: 2.5 }, 10)).toEqual({ start: 2.5, end: 10, duration: 7.5, trimmed: true });
    expect(videoTrimRange({ mediaTrimEnd: 6 }, 10)).toEqual({ start: 0, end: 6, duration: 6, trimmed: true });
    expect(videoTrimRange({ mediaTrimStart: 2, mediaTrimEnd: 9.5 }, 10)).toEqual({ start: 2, end: 9.5, duration: 7.5, trimmed: true });
  });

  test("never past the video, never shorter than half a second, never from bad values", () => {
    expect(videoTrimRange({ mediaTrimStart: 50 }, 10)).toMatchObject({ start: 9.5, end: 10, duration: 0.5 });
    expect(videoTrimRange({ mediaTrimStart: 4, mediaTrimEnd: 4.1 }, 10)).toMatchObject({ start: 4, end: 4.5, duration: 0.5 });
    expect(videoTrimRange({ mediaTrimEnd: 99 }, 10)).toEqual({ start: 0, end: 10, duration: 10, trimmed: false });
    expect(videoTrimRange({ mediaTrimStart: -3, mediaTrimEnd: "x" }, 10)).toEqual({ start: 0, end: 10, duration: 10, trimmed: false });
    expect(videoTrimRange({ mediaTrimStart: Number.NaN }, 10).start).toBe(0);
    // The video's length is not known yet: nothing is cut.
    expect(videoTrimRange({ mediaTrimStart: 3, mediaTrimEnd: 8 }, 0)).toEqual({ start: 0, end: 0, duration: 0, trimmed: false });
  });
});

describe("potong video: perintah render", () => {
  test("an untrimmed video adds nothing, so every render made before stays byte for byte the same command", () => {
    const whole = videoTrimRange({}, 30);
    expect(videoTrimInputArgs(whole)).toEqual([]);
    expect(videoTrimOutputArgs(whole)).toEqual([]);
  });

  test("a trimmed video seeks its input and limits the output's length", () => {
    const cut = videoTrimRange({ mediaTrimStart: 2.25, mediaTrimEnd: 9.75 }, 30);
    expect(videoTrimInputArgs(cut)).toEqual(["-ss", "2.25"]);
    expect(videoTrimOutputArgs(cut)).toEqual(["-t", "7.5"]);
    // Cut at the end only: no seek, just the length.
    const tail = videoTrimRange({ mediaTrimEnd: 5 }, 30);
    expect(videoTrimInputArgs(tail)).toEqual([]);
    expect(videoTrimOutputArgs(tail)).toEqual(["-t", "5"]);
    // Milliseconds at most.
    expect(videoTrimInputArgs(videoTrimRange({ mediaTrimStart: 1.23456 }, 30))).toEqual(["-ss", "1.235"]);
  });
});
