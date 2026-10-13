import { describe, expect, test } from "bun:test";
import { cleanSongTitle, resolveLyrics, timeTranscriptLyrics, type LyricsCache } from "../packages/lyrics/src";

/**
 * Modelled on content cnt_1791905780361_0vkx: the editor typed a headline into "Judul lagu"
 * ("Fatima, Salah Satu Opening …"), LRCLIB found nothing for it, and the lyrics fell back to a
 * Whisper transcript whose first segment started at 0.00 during the intro and merged two sung
 * lines. The song is on LRCLIB as "Fatima" by Kanako Itou (ファティマ). Lyric text here is made up.
 */
const HEADLINE = "Fatima, Salah Satu Opening Yang Entah Kenapa Feelsnya Ngena banget..";
const LRC = [
  "[00:00.00] ", "[00:12.40] 遠い空の向こうに光る", "[00:16.10] 名前のない星を探して", "[00:20.30] 君の声が聞こえた",
  "[00:24.00] 夜明けまで走り続ける", "[00:28.20] 運命の扉を開けて",
].join("\n");
const FATIMA = { id: 1064101, trackName: "Fatima", artistName: "Kanako Itou", albumName: "Fatima", duration: 262, instrumental: false, plainLyrics: "x", syncedLyrics: LRC };
const OTHER = { id: 5, trackName: "Fatima", artistName: "Someone Else", albumName: null, duration: 180, instrumental: false, plainLyrics: "x", syncedLyrics: "[00:01.00] unrelated words here\n[00:05.00] nothing like the clip" };

/** Whisper on the clip (clip = song from 10 s): the intro is silent, the first segment starts at 0.00 and merges two lines. */
const SPEECH = [
  {
    start: 0, end: 9.9, text: "遠い空の向こうに光る名前のない星を探して",
    words: [
      { start: 0, end: 2.6, text: "遠" }, ...[..."い空の向こうに光る"].map((text, i) => ({ start: 2.6 + i * 0.3, end: 2.9 + i * 0.3, text })),
      ...[..."名前のない星を探して"].map((text, i) => ({ start: 6.1 + i * 0.32, end: 6.4 + i * 0.32, text })),
    ],
  },
  { start: 10.3, end: 13.4, text: "君の声が聞こえた", words: [..."君の声が聞こえた"].map((text, i) => ({ start: 10.3 + i * 0.38, end: 10.65 + i * 0.38, text })) },
];

/** LRCLIB answers only for the real title (track_name, or the free-text q), like the live API. */
function fakeLrclib(tracks = [FATIMA, OTHER]) {
  const calls: string[] = [];
  const fetch = async (input: string, init?: RequestInit) => {
    const url = new URL(input);
    if (url.hostname !== "lrclib.net") {
      // AI identification from the source (title, heard lyrics): the song this clip is from.
      const body = JSON.parse(String(init?.body));
      const user = body.messages[1].content as string;
      if (user.includes("Baris:")) return Response.json({ choices: [{ message: { content: "[]" } }] });
      const known = /Lagu sudah dipastikan editor/.test(user);
      return Response.json({ choices: [{ message: { content: known ? '{"title":null,"artist":null,"confidence":0}' : '{"title":"Fatima","artist":"Kanako Itou","originalTitle":"ファティマ","language":"ja","confidence":0.8}' } }] });
    }
    calls.push(decodeURIComponent(url.search));
    const title = (url.searchParams.get("track_name") ?? url.searchParams.get("q") ?? "").trim().toLowerCase();
    const artist = (url.searchParams.get("artist_name") ?? "").toLowerCase();
    const hits = tracks.filter((track) => {
      const name = track.trackName.toLowerCase();
      const q = url.searchParams.get("q")?.toLowerCase();
      if (q !== undefined && q !== null) return q === name || q === `${track.artistName.toLowerCase()} ${name}` || q === "ファティマ";
      return (title === name || title === "ファティマ") && (!artist || artist === track.artistName.toLowerCase());
    });
    if (url.pathname === "/api/get") return hits[0] ? Response.json(hits[0]) : new Response("{}", { status: 404 });
    return Response.json(hits);
  };
  return { fetch: fetch as any, calls };
}
const ai = { apiBase: "https://gateway.test/v1", apiKey: "k", model: "m" };

describe("song title cleaning", () => {
  test("cuts a headline down to the title and leaves real titles alone", () => {
    expect(cleanSongTitle(HEADLINE)).toBe("Fatima");
    expect(cleanSongTitle("Idol (TV Size)")).toBe("Idol");
    expect(cleanSongTitle("Gurenge | Demon Slayer OP")).toBe("Gurenge");
    expect(cleanSongTitle("Unravel – Tokyo Ghoul opening")).toBe("Unravel");
    expect(cleanSongTitle("Kaikai Kitan [Full]")).toBe("Kaikai Kitan");
    expect(cleanSongTitle("Blue Bird OST...")).toBe("Blue Bird");
    expect(cleanSongTitle("Fatima")).toBeNull();
    expect(cleanSongTitle("Shinunoga E-Wa")).toBeNull();
    expect(cleanSongTitle("夜に駆ける")).toBeNull();
    expect(cleanSongTitle("(Live)")).toBeNull();
  });
});

describe("lyrics search fallback", () => {
  test("a headline typed as the title retries with the cleaned title and finds the synced lyrics", async () => {
    const net = fakeLrclib();
    const result = await resolveLyrics({ context: { title: HEADLINE }, clipDuration: 18, speech: SPEECH, override: { title: HEADLINE, artist: "Kanako Itou" }, translate: false }, { fetch: net.fetch });
    expect(result.found).toBe(true);
    expect(result.lrclibId).toBe(1064101);
    expect(result.alignment).not.toBe("transcript_only");
    expect(result.titleFallback).toEqual({ typed: HEADLINE, used: "Fatima", via: "cleaned" });
    expect(result.song).toMatchObject({ title: "Fatima", artist: "Kanako Itou", lyricsSource: "LRCLIB" });
    expect(result.notice).toContain('lirik diambil untuk "Fatima"');
    // The headline was searched first, then the cleaned title.
    expect(net.calls.findIndex((q) => q.includes(HEADLINE))).toBeLessThan(net.calls.findIndex((q) => q.includes("track_name=Fatima&")));
  });

  test("without a usable artist the automatic identification (title, original title, artist) is tried next", async () => {
    // Only Kanako Itou's track: the cleaned title alone ("Fatima", no artist) is not on this fake LRCLIB.
    const net = fakeLrclib([{ ...FATIMA, trackName: "ファティマ" }]);
    const result = await resolveLyrics({ context: { title: HEADLINE }, clipDuration: 18, speech: SPEECH, override: { title: HEADLINE }, translate: false }, { fetch: net.fetch, ai });
    expect(result.found).toBe(true);
    expect(result.identifyMethod).toBe("ai");
    expect(result.titleFallback).toEqual({ typed: HEADLINE, used: "Fatima", via: "identified" });
    expect(result.song).toMatchObject({ title: "Fatima", artist: "Kanako Itou" });
    expect(result.originalTitle).toBe("ファティマ");
  });

  test("no artist: the identified artist beats the first \"Fatima\" a bare title search returns", async () => {
    // Live LRCLIB answers q=Fatima with another artist's "Fatima" first; here OTHER comes first too.
    const net = fakeLrclib([OTHER, FATIMA]);
    const result = await resolveLyrics({ context: { title: HEADLINE }, clipDuration: 18, speech: null, override: { title: HEADLINE }, translate: false }, { fetch: net.fetch, ai });
    expect(result).toMatchObject({ found: true, lrclibId: 1064101, titleFallback: { via: "identified" } });
  });

  test("no artist and no identification: a bare cleaned title is kept only when the transcript matches its lyrics", async () => {
    const backed = await resolveLyrics({ context: {}, clipDuration: 18, speech: SPEECH, override: { title: HEADLINE }, translate: false }, { fetch: fakeLrclib([OTHER, FATIMA]).fetch });
    expect(backed).toMatchObject({ found: true, lrclibId: 1064101, titleFallback: { used: "Fatima", via: "cleaned" } });
    const unrelated = await resolveLyrics({ context: {}, clipDuration: 18, speech: SPEECH, override: { title: HEADLINE }, translate: false }, { fetch: fakeLrclib([OTHER]).fetch });
    expect(unrelated).toMatchObject({ found: false, alignment: "transcript_only" });
  });

  test("a previous run that found the song on LRCLIB is reused before asking anyone", async () => {
    const cache: LyricsCache = { song: { title: "Fatima", artist: "Kanako Itou", lyricsSource: "LRCLIB" }, language: "ja", originalTitle: "ファティマ", fullLines: [{ start: 12.4, end: 16.1, text: "遠い空の向こうに光る" }], synced: true, lrclibId: 1064101 };
    const net = fakeLrclib([]);
    const result = await resolveLyrics({ context: {}, clipDuration: 18, speech: SPEECH, override: { title: HEADLINE }, cache, translate: false }, { fetch: net.fetch });
    expect(result).toMatchObject({ found: true, identifyMethod: "cache", lrclibId: 1064101, titleFallback: { typed: HEADLINE, used: "Fatima", via: "identified" } });
  });

  test("only when every search fails: the transcript, with lines starting at their first sung word", async () => {
    const result = await resolveLyrics({ context: { title: HEADLINE }, clipDuration: 18, speech: SPEECH, override: { title: HEADLINE }, translate: false }, { fetch: fakeLrclib([]).fetch });
    expect(result.found).toBe(false);
    expect(result.alignment).toBe("transcript_only");
    expect(result.confidence).toBe(0);
    expect(result.titleFallback).toBeUndefined();
    expect(result.notice).toContain("periksa tiap baris");
    // Not at 0.00 in the intro, and the merged segment is two lines.
    expect(result.lines.map((line) => line.text)).toEqual(["遠い空の向こうに光る", "名前のない星を探して", "君の声が聞こえた"]);
    expect(result.lines[0].start).toBeGreaterThan(1);
  });
});

describe("transcript-only timing", () => {
  test("a first word stretched over the intro is trimmed, so the line starts when it is sung", () => {
    const [first] = timeTranscriptLyrics(SPEECH);
    expect(first.start).toBeGreaterThanOrEqual(1.3);
    expect(first.start).toBeLessThan(2.6);
    expect(first.words![0].start).toBe(first.start);
  });

  test("a segment that merges two sung lines splits at the pause between them", () => {
    const lines = timeTranscriptLyrics(SPEECH);
    expect(lines).toHaveLength(3);
    expect(lines[0].text).toBe("遠い空の向こうに光る");
    expect(lines[1].text).toBe("名前のない星を探して");
    expect(lines[1].start).toBe(6.1);
    // Lines end shortly after their last word and never run into the next line.
    expect(lines[0].end).toBeLessThanOrEqual(lines[1].start);
    expect(lines[0].end).toBeLessThanOrEqual(5.3 + 0.6);
    expect(lines[2].end).toBeLessThanOrEqual(13.4);
  });

  test("a lone first word long before the rest moves up to it; Latin lines split on pauses too", () => {
    const lines = timeTranscriptLyrics([
      { start: 0, end: 12, text: "Oh I will run to you tonight and I will never stop", words: [
        { start: 0, end: 0.4, text: "Oh" }, { start: 6, end: 6.2, text: "I" }, { start: 6.2, end: 6.5, text: "will" }, { start: 6.5, end: 6.8, text: "run" },
        { start: 6.8, end: 7, text: "to" }, { start: 7, end: 7.3, text: "you" }, { start: 7.3, end: 8, text: "tonight" },
        { start: 9.2, end: 9.4, text: "and" }, { start: 9.4, end: 9.5, text: "I" }, { start: 9.5, end: 9.8, text: "will" }, { start: 9.8, end: 10.2, text: "never" }, { start: 10.2, end: 10.9, text: "stop" },
      ] },
    ]);
    expect(lines.map((line) => line.text)).toEqual(["Oh I will run to you tonight", "and I will never stop"]);
    expect(lines[0].start).toBeGreaterThan(5.4);
    expect(lines[1].start).toBe(9.2);
  });

  test("without word timings only an implausibly early start is moved; punctuation-only segments are dropped", () => {
    const lines = timeTranscriptLyrics([
      { start: 0, end: 14, text: "君の声" },
      { start: 14, end: 15, text: "♪" },
      { start: 15, end: 18, text: "聞こえた" },
    ]);
    expect(lines.map((line) => line.text)).toEqual(["君の声", "聞こえた"]);
    expect(lines[0].start).toBeGreaterThan(12);
    expect(lines[1]).toMatchObject({ start: 15, end: 18 });
  });
});
