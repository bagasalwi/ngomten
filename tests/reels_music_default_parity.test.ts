import { describe, expect, test } from "bun:test";
import baseline from "./fixtures/reels_music_default_baseline.json";
import { recordReelsMusicBaseline } from "./helpers/record-reels-music-baseline";

/**
 * Reels Card and Music with default configs render exactly as before select-to-resize. The
 * fixture was recorded from main (ac9aeb2) with tests/helpers/record-reels-music-baseline.ts.
 * Render inputs (overlay HTML, ffmpeg filter, ASS options) must always match. The captured PNGs
 * and decoded MP4 frames depend on the Chromium and ffmpeg builds, so they are compared only with
 * REELS_MUSIC_PIXEL_BASELINE=1 on the machine that recorded them.
 */
describe("Reels Card and Music default renders", () => {
  test("render inputs and (on the recording machine) pixels are byte-identical to the baseline", async () => {
    const now = await recordReelsMusicBaseline();
    const expected = baseline as Record<string, string>;
    expect(Object.keys(now).sort()).toEqual(Object.keys(expected).sort());
    const pixels = process.env.REELS_MUSIC_PIXEL_BASELINE === "1";
    const changed = Object.keys(expected).filter((key) => (pixels || key.startsWith("input/")) && now[key] !== expected[key]);
    expect(changed).toEqual([]);
  }, 180000);
});
