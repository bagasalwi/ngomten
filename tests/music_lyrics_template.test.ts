import { getLibassFontsDir } from "../apps/video-renderer/src/libass-fonts";
import { expect, test } from "bun:test";
import { mkdtemp, readFile } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import {
  MUSIC_LYRICS_DEFAULTS, MUSIC_LYRICS_ID, MUSIC_LYRICS_SLUG, resolveMusicLyrics, validateMusicLyrics, applyLyricsResult,
  mergeIncomingLyrics, effectiveLyricLines, renderMusicLyricsHtml, musicLyricsBlockHtml, musicLyricsVideoFilter, composeMusicCredit, ASS_INTER_EM,
  karaokeProgress, activeLyricLine, musicLyricsAssStyle, buildAssDocument, musicLyricsAssOptions, assFilter,
  templateRegistry, getBuiltInTemplateDefaults, templateIdForSlug, validateTemplateDefaultConfig, pickTemplateDefaultConfig,
  isReelsCard, REELS_CARD_DEFAULTS, validateReelsCard,
} from "../packages/template-engine/src";
import { musicLyricsFfmpegArgs, writeMusicLyricsAss } from "../apps/video-renderer/src/music-lyrics";
import { MOKULTUR, mokulturUrlAssets } from "./helpers/mokultur-brand";

const lines = [
  { start: 1, end: 3, text: "「さよなら」だけだった", romanized: "\"sayonara\" dake datta", translation: "Hanya \"selamat tinggal\"" },
  { start: 3, end: 6, text: "Take my hand", words: [{ start: 3, end: 3.5, text: "Take" }, { start: 3.5, end: 4, text: "my" }, { start: 4, end: 5, text: "hand" }] },
  { start: 9, end: 14, text: "after the clip" },
];
const config = resolveMusicLyrics({ songTitle: "夜に駆ける", songArtist: "YOASOBI", songAlbum: "THE BOOK", creditLine: "© Sony Music Japan · Lirik: LRCLIB", lyrics: { status: "ready", lines } });

test("template is registered as a 9:16 video template with coded defaults", () => {
  expect(templateRegistry.get(MUSIC_LYRICS_SLUG)).toMatchObject({ id: MUSIC_LYRICS_ID, type: "video", dimensions: { width: 1080, height: 1920 } });
  expect(templateIdForSlug(MUSIC_LYRICS_SLUG)).toBe(MUSIC_LYRICS_ID);
  const defaults = getBuiltInTemplateDefaults(MUSIC_LYRICS_ID);
  expect(defaults).toMatchObject({ layoutStyle: MUSIC_LYRICS_SLUG, aspectRatio: "9:16", lyricsHighlightColor: "#F1FF32", lyricsKaraoke: true });
  // Song text and lyrics are per output, never template defaults.
  expect(defaults.lyrics).toBeUndefined();
  expect(pickTemplateDefaultConfig({ ...config, lyricsFontSize: 70 })).toMatchObject({ lyricsFontSize: 70, layoutStyle: MUSIC_LYRICS_SLUG });
  expect(pickTemplateDefaultConfig(config).lyrics).toBeUndefined();
  expect(pickTemplateDefaultConfig(config).creditLine).toBeUndefined();
  expect(validateTemplateDefaultConfig({ ...defaults })).toBeNull();
  expect(validateMusicLyrics(MUSIC_LYRICS_DEFAULTS)).toBeNull();
  // Reels Card is untouched.
  expect(isReelsCard(MUSIC_LYRICS_ID)).toBe(false);
  expect(validateReelsCard(REELS_CARD_DEFAULTS)).toBeNull();
});

test("validation: ranges, colours, layout, lines and the required credit at render time", () => {
  expect(validateMusicLyrics(config)).toBeNull();
  expect(validateMusicLyrics({ ...config, lyricsFontSize: 500 })).toContain("Ukuran lirik");
  expect(validateMusicLyrics({ ...config, lyricsHighlightColor: "yellow" })).toContain("hex");
  expect(validateMusicLyrics({ ...config, lyricsPosition: "left" })).toContain("pilihan");
  expect(validateMusicLyrics({ ...config, aspectRatio: "4:5" })).toContain("1080 × 1920");
  expect(validateMusicLyrics({ ...config, cardWidth: 1080, cardX: 100 })).toContain("keluar");
  expect(validateMusicLyrics({ ...config, lyrics: { status: "ready", lines: [{ start: 5, end: 2, text: "x" }] } })).toContain("waktu");
  expect(validateMusicLyrics({ ...config, lyrics: { status: "ready", lines: [{ start: 0, end: 2, text: 5 }] } })).toContain("teks");
  expect(validateMusicLyrics({ ...config, lyricsOffsetSeconds: 120 })).toContain("lyricsOffsetSeconds");
  expect(validateMusicLyrics({ ...config, creditLine: "" })).toBeNull();
  expect(validateMusicLyrics({ ...config, creditLine: "  " }, { forRender: true })).toContain("kredit");
  expect(validateMusicLyrics({ ...config, lyrics: { status: "pending", lines } }, { forRender: true })).toContain("Lirik masih dibuat");
});

test("resolve results fill song fields and credit only while they are empty or automatic", () => {
  const song = { title: "夜に駆ける", artist: "YOASOBI", album: "THE BOOK", credit: "© Sony Music Entertainment (Japan) Inc.", lyricsSource: "LRCLIB" };
  expect(composeMusicCredit(song)).toBe("© Sony Music Entertainment (Japan) Inc. · Lirik: LRCLIB");
  expect(composeMusicCredit({ title: "x", artist: "Raisa", lyricsSource: "Transkripsi otomatis" })).toBe("© Raisa · Lirik: Transkripsi otomatis");
  const first = applyLyricsResult(resolveMusicLyrics({}), { status: "ready", lines, song });
  expect(first).toMatchObject({ songTitle: "夜に駆ける", songArtist: "YOASOBI", songAlbum: "THE BOOK", creditLine: "© Sony Music Entertainment (Japan) Inc. · Lirik: LRCLIB" });
  // Editor typed a custom credit: a later result keeps it, but updates the untouched title.
  const edited = { ...first, creditLine: "© Label resmi · Lirik: LRCLIB" };
  const second = applyLyricsResult(edited, { status: "ready", lines, song: { ...song, title: "Yoru ni Kakeru" } });
  expect(second.creditLine).toBe("© Label resmi · Lirik: LRCLIB");
  expect(second.songTitle).toBe("Yoru ni Kakeru");
});

test("autosaves never overwrite a newer job result, but hand edits of the same request win", () => {
  const stored = { lyrics: { status: "ready", requestId: "r1", lines, updatedAt: "2026-10-12T10:00:05.000Z", song: { title: "A", artist: "B", lyricsSource: "LRCLIB" } } };
  const stale = { ...config, songTitle: "", lyrics: { status: "pending", requestId: "r1", lines: [], updatedAt: "2026-10-12T10:00:00.000Z" } };
  const merged = mergeIncomingLyrics(stored, stale);
  expect(merged.lyrics.status).toBe("ready");
  expect(merged.songTitle).toBe("A");
  const handEdit = { ...stale, lyrics: { ...stale.lyrics, status: "ready", edited: true, lines: [{ start: 0, end: 1, text: "ditulis tangan" }] } };
  expect(mergeIncomingLyrics(stored, handEdit)).toBe(handEdit);
  const fresh = { ...stale, lyrics: { ...stored.lyrics, updatedAt: "2026-10-12T10:00:05.000Z", lines: [] } };
  expect(mergeIncomingLyrics(stored, fresh)).toBe(fresh);
  expect(mergeIncomingLyrics(null, stale)).toBe(stale);
});

test("only lines inside the clip are shown, after the global offset", () => {
  expect(effectiveLyricLines(config, 8).map(l => [l.start, l.end, l.text])).toEqual([[1, 3, lines[0].text], [3, 6, "Take my hand"]]);
  const shifted = effectiveLyricLines({ ...config, lyricsOffsetSeconds: -1.5 }, 8);
  expect(shifted.map(l => [l.start, l.end])).toEqual([[0, 1.5], [1.5, 4.5], [7.5, 8]]);
  expect(effectiveLyricLines({ ...config, lyricsOffsetSeconds: -1.5 }, 8)[1].words?.[0]).toMatchObject({ start: 1.5, end: 2 });
});

test("song card HTML shows title, artist, album and credit, escaped", () => {
  // Mokultur's brand gives the default badge ("<workspace> Music") and the logos.
  const { badge: _codeDefault, ...withoutBadge } = config;
  const html = renderMusicLyricsHtml(resolveMusicLyrics({ ...withoutBadge, songTitle: "<b>Idol</b>" }, MOKULTUR), mokulturUrlAssets());
  expect(html).toContain("&lt;b&gt;Idol&lt;/b&gt;");
  expect(html).toContain("YOASOBI");
  expect(html).toContain("THE BOOK");
  expect(html).toContain("© Sony Music Japan · Lirik: LRCLIB");
  expect(html).toContain('id="music-card"');
  expect(html).toContain("Mokultur Music");
  expect(html).not.toContain("<script");
  expect(renderMusicLyricsHtml({ ...config, showAlbum: false })).not.toContain("THE BOOK");
});

test("preview lyric block matches the ASS options: karaoke fill, romaji and translation, position", () => {
  expect(activeLyricLine(lines, 2)?.text).toBe(lines[0].text);
  expect(activeLyricLine(lines, 7)).toBeNull();
  expect(karaokeProgress(lines[1], 3.75).map(w => w.fill)).toEqual([1, 0.5, 0]);
  const html = musicLyricsBlockHtml(config, lines, 2);
  expect(html).toContain("bottom:640px");
  // libass sizes Inter by ascent + descent: 64 ASS px draw as 52.89 CSS px on 64 px lines.
  expect(ASS_INTER_EM).toBeCloseTo(2048 / 2478, 10);
  expect(html).toContain("52.89px/64px Inter");
  expect(html).toContain("sayonara");
  expect(html).toContain("Hanya");
  expect(html).toContain("#F1FF32");
  const plain = musicLyricsBlockHtml({ ...config, lyricsKaraoke: false, lyricsShowRomanized: false, lyricsShowTranslation: false, lyricsPosition: "top", lyricsMarginV: 300 }, lines, 2);
  expect(plain).toContain("top:300px");
  expect(plain).not.toContain("sayonara");
  expect(plain).not.toContain("#F1FF32");
  expect(musicLyricsBlockHtml({ ...config, lyricsVisible: false }, lines, 2)).toBe("");
  const ass = buildAssDocument(effectiveLyricLines(config, 8), musicLyricsAssStyle(config), musicLyricsAssOptions(config));
  expect(ass).toContain("Style: Default,Inter,64,&H0032FFF1,&H00FFFFFF,&H00000000");
  expect(ass).toContain(",2,70,70,640,1");
  expect(ass).toContain("{\\kf200}「さよなら」だけだった\\N");
  expect(ass).toContain("{\\kf50}Take {\\kf50}my {\\kf100}hand");
  expect(ass).not.toContain("after the clip");
});

test("renderer filter burns the ASS file after the branding overlay", () => {
  const filter = musicLyricsVideoFilter(config, 8, assFilter("/tmp/render 1/lyrics.ass", "/opt/fonts"));
  expect(filter).toContain("[media][1:v]overlay=0:0:eof_action=repeat[branded];[branded]ass='/tmp/render 1/lyrics.ass':fontsdir='/opt/fonts'[out]");
  expect(filter).toContain("crop=270:480,boxblur=6:2,scale=1080:1920:flags=bilinear");
  expect(filter).toContain("y=(H-h)/2+-260");
  expect(musicLyricsVideoFilter({ ...config, lyricsVisible: false }, 8, "ass='x'")).toEndWith("[branded]null[out]");
  expect(musicLyricsVideoFilter(config, 8)).toEndWith("[branded]null[out]");
  expect(() => musicLyricsVideoFilter({ ...config, mediaScale: 9 }, 8)).toThrow();
  const args = musicLyricsFfmpegArgs("in.mp4", true, "overlay.png", "out.mp4", config, 8, 20, "medium", "ass='l.ass'");
  expect(args[args.indexOf("-filter_complex") + 1]).toEndWith("[branded]ass='l.ass'[out]");
  expect(args).toContain("0:a?");
  const still = musicLyricsFfmpegArgs("in.jpg", false, "overlay.png", "out.mp4", config, 8, 20, "medium");
  expect(still).toContain("anullsrc=channel_layout=stereo:sample_rate=44100");
  expect(still).toContain("2:a");
});

test("writeMusicLyricsAss writes clip lines and returns the libass filter, or nothing without lyrics", async () => {
  const dir = await mkdtemp(join(tmpdir(), "music-lyrics-"));
  const assPath = join(dir, "lyrics.ass");
  const filter = await writeMusicLyricsAss(config, 8, assPath);
  const fontsDir = await getLibassFontsDir();
  expect(filter).toBe(`ass='${assPath}'${fontsDir ? `:fontsdir='${fontsDir}'` : ""}`);
  const doc = await readFile(assPath, "utf8");
  expect(doc).toContain("Title: 夜に駆ける");
  expect(doc).toContain("Dialogue: 0,0:00:01.00,0:00:03.00");
  expect(await writeMusicLyricsAss({ ...config, lyrics: { status: "ready", lines: [] } }, 8, assPath)).toBeUndefined();
});
