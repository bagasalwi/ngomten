import { describe, expect, test } from "bun:test";
import baseline from "./fixtures/music_lyrics_existing_baseline.json";
import { recordMusicLyricsBaseline } from "./helpers/record-music-lyrics-baseline";

/**
 * Music outputs saved before lyric fonts, karaoke romaji and the card title render exactly as they
 * did on 5596b9f: the ASS document, the preview lyric block at several times and the card HTML.
 * The decoded MP4 frames (a Japanese line in the default font) depend on the machine's ffmpeg and
 * fonts, so they are compared only with MUSIC_LYRICS_PIXEL_BASELINE=1 where they were recorded.
 */
describe("existing Music outputs", () => {
  test("render inputs (and, on the recording machine, pixels) are byte-identical to 5596b9f", async () => {
    const pixels = process.env.MUSIC_LYRICS_PIXEL_BASELINE === "1";
    const now = await recordMusicLyricsBaseline({ pixels });
    const expected = baseline as Record<string, string>;
    const keys = Object.keys(expected).filter((key) => pixels || !key.startsWith("pixels/"));
    expect(Object.keys(now).sort()).toEqual(keys.sort());
    expect(keys.filter((key) => now[key] !== expected[key])).toEqual([]);
  }, 400000);
});
