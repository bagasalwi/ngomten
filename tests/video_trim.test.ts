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

/**
 * Tahap 3d (22 Dec 2026): Potong video in every reel, not only Reels Card and Classic White. One
 * range for the preview and the render, the times people set stay the source video's seconds, and
 * the render gets them in the reel's own seconds.
 */
import { layersReelCardWindow, MEDIA_CUT_KEYS, NO_MEDIA_CUT, cutConfig, effectiveLyricLines, pickMediaCut, quoteRevealTimes, reelKeptRange, videoCutInputArgs } from "../packages/template-engine/src";

describe("potong video di semua reels: bagian yang dipakai", () => {
  test("a reel is 180 seconds at most, and the kept part may come from later in a long video", () => {
    expect(reelKeptRange({}, 40)).toEqual({ start: 0, end: 40, duration: 40, trimmed: false });
    // Untouched long video: the first 180 seconds, as before, with no cut in the command.
    expect(reelKeptRange({}, 300)).toEqual({ start: 0, end: 180, duration: 180, trimmed: false });
    expect(reelKeptRange({ mediaTrimStart: 262, mediaTrimEnd: 295 }, 300)).toEqual({ start: 262, end: 295, duration: 33, trimmed: true });
    expect(reelKeptRange({ mediaTrimStart: 50 }, 300)).toEqual({ start: 50, end: 230, duration: 180, trimmed: true });
  });

  test("the cut survives a reload and a template switch: its two keys are picked as saved", () => {
    expect([...MEDIA_CUT_KEYS]).toEqual(["mediaTrimStart", "mediaTrimEnd", "mediaPieces"]);
    expect(pickMediaCut({ mediaPieces: [{ start: 0, end: 4 }, { start: 6, end: 9 }], mediaTrimEnd: 9 })).toEqual({ mediaTrimEnd: 9, mediaPieces: [{ start: 0, end: 4 }, { start: 6, end: 9 }] });
    expect(pickMediaCut({ headline: "x", mediaTrimStart: 11, mediaTrimEnd: null })).toEqual({ mediaTrimStart: 11, mediaTrimEnd: null });
    expect(pickMediaCut({ headline: "x" })).toEqual({});
    expect(pickMediaCut(undefined)).toEqual({});
    // Bad values are left out, never saved again.
    expect(pickMediaCut({ mediaTrimStart: "4", mediaTrimEnd: Number.NaN, mediaPieces: null })).toEqual({});
    expect(NO_MEDIA_CUT).toEqual({ mediaTrimStart: 0, mediaTrimEnd: null, mediaPieces: null });
  });

  test("the input is read only over the kept part, so a clip that must stop at the cut stops there", () => {
    expect(videoCutInputArgs(reelKeptRange({}, 30))).toEqual([]);
    expect(videoCutInputArgs(reelKeptRange({}, 300))).toEqual([]);
    expect(videoCutInputArgs(reelKeptRange({ mediaTrimStart: 2.25, mediaTrimEnd: 9.75 }, 30))).toEqual(["-ss", "2.25", "-t", "7.5"]);
    expect(videoCutInputArgs(reelKeptRange({ mediaTrimEnd: 5 }, 30))).toEqual(["-t", "5"]);
    expect(videoCutInputArgs(undefined)).toEqual([]);
  });
});

describe("potong video di semua reels: waktu ikut bergeser", () => {
  const cut = reelKeptRange({ mediaTrimStart: 5, mediaTrimEnd: 15 }, 30);

  test("nothing changes without a cut at the start", () => {
    const config = { layerCardStart: 2, lyrics: { status: "ready", lines: [{ start: 1, end: 2, text: "a" }] } };
    expect(cutConfig(config, reelKeptRange({}, 30))).toBe(config);
    expect(cutConfig(config, reelKeptRange({ mediaTrimEnd: 9 }, 30))).toBe(config);
  });

  test("lyrics follow the song: lines and words shift with the cut, together with their offset", () => {
    const config = { layoutStyle: "song-lyrics", lyricsOffsetSeconds: 2, lyrics: { status: "ready", lines: [
      { start: 0, end: 2, text: "sebelum" }, { start: 2, end: 5, text: "terpotong", words: [{ start: 2, end: 3, text: "ter" }, { start: 3.5, end: 5, text: "potong" }] }, { start: 8, end: 10, text: "utuh" }, { start: 20, end: 22, text: "sesudah" },
    ] } };
    const lines = effectiveLyricLines(cutConfig(config, cut), cut.duration);
    // Shown at line + 2 − 5: the first is over before the cut, the last starts after it.
    expect(lines.map((l) => [l.text, l.start, l.end])).toEqual([["terpotong", 0, 2], ["utuh", 5, 7]]);
    expect(lines[0].words?.map((w) => [w.text, w.start, w.end])).toEqual([["potong", 0.5, 2]]);
    // The saved config is not touched.
    expect(config.lyrics.lines[2].start).toBe(8);
    expect(config.lyricsOffsetSeconds).toBe(2);
  });

  test("a floating card keeps its place in the video", () => {
    const at = (config: Record<string, unknown>) => layersReelCardWindow(cutConfig(config, cut), cut.duration);
    expect(at({ layerCardStart: 8, layerCardDuration: 4 })).toEqual({ start: 3, end: 7 });
    // Started before the cut: shown from the first frame for what is left of it.
    expect(at({ layerCardStart: 2, layerCardDuration: 6 })).toEqual({ start: 0, end: 3 });
    expect(at({ layerCardStart: 8, layerCardDuration: null })).toEqual({ start: 3, end: 10 });
    expect(at({})).toBeNull();
    // Over before the cut: never shown.
    expect(at({ layerCardStart: 0, layerCardDuration: 4 })).toEqual({ start: 10, end: 10 });
  });

  test("a quote appears with the voice, wherever the video starts", () => {
    const config = { layoutStyle: "reels-quote", quoteText: "satu dua tiga", quoteReveal: true, quoteOffset: 1, quoteTiming: { start: 6, end: 9, words: [{ start: 4, end: 4.5, text: "satu" }, { start: 6, end: 7, text: "dua" }, { start: 8, end: 9, text: "tiga" }] } };
    expect(quoteRevealTimes(config)).toEqual([5, 7, 9]);
    expect(quoteRevealTimes(cutConfig(config, cut))).toEqual([0, 2, 4]);
  });
});
