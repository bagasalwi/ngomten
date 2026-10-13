import { describe, expect, test } from "bun:test";
import {
  LYRICS_FONTS, MUSIC_LYRICS_DEFAULTS, applyLyricsResult, buildAssDocument, effectiveLyricLines, isLyricsFontFamily, karaokeMainSpans, karaokeRomajiSpans,
  lyricsCssFamily, lyricsFont, lyricsFontFaceCss, lyricsFontsNeeded, moraCount, musicCardTitle, musicLyricsAssOptions, musicLyricsAssStyle, musicLyricsBlockHtml,
  renderMusicLyricsHtml, resolveMusicLyrics, validRomanizedParts, validateMusicLyrics,
} from "../packages/template-engine/src";
import { existsSync, statSync } from "node:fs";
import { resolve } from "node:path";

const base = { songTitle: "夜に駆ける", songArtist: "YOASOBI", creditLine: "© Sony Music · Lirik: LRCLIB" };
/** Romaji parts as the local romanizer makes them (packages/lyrics romanizeJapaneseParts). */
const PARTS = [{ text: "夜", romanized: "Yoru" }, { text: "に", romanized: "ni" }, { text: "駆ける", romanized: "kakeru" }];
const PARTS_LINE = { start: 1, end: 4, text: "夜に駆ける", romanized: "Yoru ni kakeru", romanizedParts: PARTS, translation: "Berlari di malam" };
const WORDS_LINE = { ...PARTS_LINE, words: [{ start: 1, end: 1.4, text: "夜" }, { start: 1.4, end: 1.6, text: "に" }, { start: 2, end: 2.4, text: "駆" }, { start: 2.4, end: 2.8, text: "け" }, { start: 2.8, end: 3.4, text: "る" }] };

describe("lyric font option", () => {
  test("a short curated list of local OFL fonts, with Japanese coverage, files for libass and the browser", () => {
    expect(LYRICS_FONTS.map((font) => font.family)).toEqual(["Inter", "Noto Sans JP", "M PLUS Rounded 1c", "Zen Maru Gothic", "Noto Serif JP", "Poppins", "Oswald"]);
    expect(LYRICS_FONTS.filter((font) => font.japanese).length).toBeGreaterThanOrEqual(4);
    for (const font of LYRICS_FONTS.filter((item) => item.stem)) {
      for (const style of ["Regular", "Bold"]) {
        expect(statSync(resolve("apps/video-renderer/fonts", `${font.stem}-${style}.ttf`)).size).toBeGreaterThan(10_000);
        expect(statSync(resolve("apps/web/static/fonts/lyrics", `${font.stem}-${style}.woff2`)).size).toBeGreaterThan(5_000);
      }
      expect(existsSync(resolve("apps/video-renderer/fonts", `${font.stem}-LICENSE.txt`))).toBe(true);
      expect(existsSync(resolve("apps/web/static/fonts/lyrics", `${font.stem}-LICENSE.txt`))).toBe(true);
      expect(lyricsFontFaceCss(font.family)).toContain(`/fonts/lyrics/${font.stem}-Bold.woff2`);
    }
    expect(lyricsFontFaceCss("Inter")).toBe("");
  });

  test("validation: absent is the default, a listed family is accepted, anything else is refused", () => {
    expect(validateMusicLyrics(base)).toBeNull();
    for (const family of LYRICS_FONTS.map((font) => font.family)) expect(validateMusicLyrics({ ...base, lyricsFontFamily: family })).toBeNull();
    for (const bad of ["Comic Sans", "", 3, null, "noto sans jp"]) expect(validateMusicLyrics({ ...base, lyricsFontFamily: bad })).toBe("Font lirik: pilihan tidak valid.");
    expect(isLyricsFontFamily("Oswald")).toBe(true);
    expect(lyricsFont("unknown").family).toBe("Inter");
    expect(validateMusicLyrics({ ...base, lyricsKaraokeRomanized: "ya" })).toContain("lyricsKaraokeRomanized");
    expect(validateMusicLyrics({ ...base, cardTitle: "x".repeat(201) })).toContain("cardTitle");
  });

  test("new settings are not template defaults: old outputs and workspace defaults stay as they were", () => {
    for (const key of ["lyricsFontFamily", "lyricsKaraokeRomanized", "cardTitle"]) expect(key in MUSIC_LYRICS_DEFAULTS).toBe(false);
    expect(musicLyricsAssOptions(base)).toEqual({ width: 1080, height: 1920, karaoke: true, showRomanized: true, showTranslation: true, title: "夜に駆ける" });
  });

  test("ASS uses the chosen family; Latin fonts draw Japanese runs in Noto Sans JP, like the preview's font stack", () => {
    const lines = [{ start: 0, end: 2, text: "Run 夜に駆ける", romanized: "Run yoru ni kakeru" }];
    const jp = buildAssDocument(lines, musicLyricsAssStyle({ ...base, lyricsFontFamily: "Zen Maru Gothic" }), musicLyricsAssOptions({ ...base, lyricsFontFamily: "Zen Maru Gothic" }));
    expect(jp).toContain("Style: Default,Zen Maru Gothic,64,");
    expect(jp).not.toContain("\\fn");
    const config = { ...base, lyricsFontFamily: "Poppins", lyricsKaraoke: false };
    expect(musicLyricsAssOptions(config).cjkFallbackFont).toBe("Noto Sans JP");
    const latin = buildAssDocument(lines, musicLyricsAssStyle(config), musicLyricsAssOptions(config));
    expect(latin).toContain("Style: Default,Poppins,64,");
    expect(latin).toContain("Run {\\fnNoto Sans JP}夜に駆ける{\\fnPoppins}");
    expect(lyricsCssFamily("Poppins")).toBe("'Poppins','Noto Sans JP',sans-serif");
    expect(lyricsFontsNeeded("Poppins", true)).toEqual(["Poppins", "Noto Sans JP"]);
    expect(lyricsFontsNeeded("Noto Serif JP", true)).toEqual(["Noto Serif JP"]);
    expect(lyricsFontsNeeded("Inter", true)).toEqual([]);
  });

  test("the preview block uses the font's ASS size and rows; romaji and translation use the same family", () => {
    const config = resolveMusicLyrics({ ...base, lyricsFontFamily: "Noto Sans JP", lyricsKaraoke: false, lyrics: { status: "ready", lines: [PARTS_LINE] } });
    const html = musicLyricsBlockHtml(config, effectiveLyricLines(config), 2);
    // 64 ASS px are 64 × 1000 / 1448 CSS px in Noto Sans JP; rows are 64 and 38 px tall.
    expect(html).toContain("font:700 44.2px/0 'Noto Sans JP',sans-serif");
    expect(html).toContain('<span style="line-height:64px">夜に駆ける</span>');
    expect(html).toContain("font-size:26.24px;line-height:38px;font-weight:400");
    expect(html).toContain("Yoru ni kakeru");
    expect(html).toContain("Berlari di malam");
  });
});

describe("karaoke romaji timing", () => {
  test("romaji parts are used only while they match the line", () => {
    expect(validRomanizedParts(PARTS_LINE)).toEqual(PARTS);
    expect(validRomanizedParts({ ...PARTS_LINE, romanized: "yoru ni kakeru" })).toEqual(PARTS);
    expect(validRomanizedParts({ ...PARTS_LINE, romanized: "Yoru ni kakeru yo" })).toBeNull();
    expect(validRomanizedParts({ ...PARTS_LINE, text: "夜に駆けた" })).toBeNull();
    expect(moraCount("kakeru")).toBe(3);
    expect(moraCount("shin")).toBe(2);
    expect(moraCount("!")).toBe(1);
  });

  test("with word timings each romaji word fills while the text it reads is sung", () => {
    const spans = karaokeRomajiSpans(WORDS_LINE)!;
    expect(spans.map((span) => [span.text, span.start, Number(span.end.toFixed(2))])).toEqual([["Yoru ", 1, 1.4], ["ni ", 1.4, 1.6], ["kakeru", 2, 3.4]]);
    // The line itself keeps its word timings.
    expect(karaokeMainSpans(WORDS_LINE)).toBeNull();
  });

  test("without word timings both lines split the line's time by morae, part by part", () => {
    const main = karaokeMainSpans(PARTS_LINE)!;
    const romaji = karaokeRomajiSpans(PARTS_LINE)!;
    // Yoru (2) + ni (1) + kakeru (3) = 6 morae over 3 s.
    expect(main.map((span) => [span.text, span.start, span.end])).toEqual([["夜", 1, 2], ["に", 2, 2.5], ["駆ける", 2.5, 4]]);
    expect(romaji.map((span) => [span.start, span.end])).toEqual(main.map((span) => [span.start, span.end]));
  });

  test("typed romaji (no parts) splits the sung time by morae of its own words", () => {
    const line = { start: 0, end: 4, text: "夜に駆ける", romanized: "yoru ni kakeru", words: [{ start: 0.5, end: 1, text: "夜に" }, { start: 1.5, end: 3.5, text: "駆ける" }] };
    const spans = karaokeRomajiSpans(line)!;
    expect(spans[0].start).toBe(0.5);
    expect(spans.at(-1)!.end).toBe(3.5);
    expect(spans.map((span) => span.text)).toEqual(["yoru ", "ni ", "kakeru"]);
  });

  test("ASS: the romaji line restarts the karaoke clock (\\kt0) and fills in step; translation stays plain", () => {
    const config = { ...base, lyricsKaraokeRomanized: true };
    const doc = buildAssDocument([PARTS_LINE], musicLyricsAssStyle(config), musicLyricsAssOptions(config));
    const body = doc.split("\n").find((row) => row.startsWith("Dialogue"))!.split(",,").pop()!;
    expect(body).toBe("{\\kf100}夜{\\kf50}に{\\kf150}駆ける\\N{\\fs38\\b0\\1c&H0032FFF1\\2c&H00E9F0F3\\kt0}{\\kf100}Yoru {\\kf50}ni {\\kf150}kakeru{\\r}\\N{\\k0\\fs38\\b0\\1c&H00E9F0F3\\2c&H00E9F0F3}Berlari di malam{\\r}");
    // Off (the default): the romaji line is exactly as before.
    const before = buildAssDocument([PARTS_LINE], musicLyricsAssStyle(base), musicLyricsAssOptions(base));
    expect(before).toContain("{\\kf300}夜に駆ける\\N{\\fs38\\b0\\1c&H00E9F0F3\\2c&H00E9F0F3}Yoru ni kakeru{\\r}");
  });

  test("the preview fills the same pieces at the same times as the ASS", () => {
    const config = resolveMusicLyrics({ ...base, lyricsKaraokeRomanized: true, lyricsShowTranslation: false, lyrics: { status: "ready", lines: [WORDS_LINE] } });
    const html = musicLyricsBlockHtml(config, effectiveLyricLines(config), 2.7);
    // 2.7 s: 夜 and に sung, 駆 sung, け half, る not yet; romaji "kakeru" (2.0–3.4) is half sung.
    expect(html).toContain('<span style="color:#F1FF32;">Yoru </span>');
    expect(html).toContain(`<span style="position:relative;color:#F3F0E9;">kakeru<span aria-hidden="true" data-fill="50.0" style="position:absolute;left:0;top:0;width:50.0%;overflow:hidden;white-space:nowrap;color:#F1FF32;">kakeru</span></span>`);
    expect(html).toMatch(/color:#FFFFFF;">け<span aria-hidden="true" data-fill="75.0"[^>]*color:#F1FF32;">け</);
    expect(html).toContain('<span style="color:#FFFFFF;">る</span>');
  });
});

describe("song title and card title", () => {
  test("the card shows the card title when there is one, otherwise the song title", () => {
    expect(musicCardTitle({ songTitle: "Fatima" })).toBe("Fatima");
    expect(musicCardTitle({ songTitle: "Fatima", cardTitle: "  " })).toBe("Fatima");
    const html = renderMusicLyricsHtml({ ...base, songTitle: "Fatima", cardTitle: "Opening yang feelsnya ngena" });
    expect(html).toContain(">Opening yang feelsnya ngena</div>");
    expect(html).not.toContain(">Fatima</div>");
  });

  test("a headline typed as the song title moves to the card title when the lyrics came from another title", () => {
    const headline = "Fatima, Salah Satu Opening Yang Entah Kenapa Feelsnya Ngena banget..";
    const config = { ...base, songTitle: headline, songArtist: "Kanako Itou", lyrics: { status: "ready", lines: [], song: { title: headline, artist: "Kanako Itou" } } };
    const next = applyLyricsResult(config, { status: "ready", lines: [], song: { title: "Fatima", artist: "Kanako Itou", lyricsSource: "LRCLIB" }, titleFallback: { typed: headline, used: "Fatima", via: "cleaned" } });
    expect(next.songTitle).toBe("Fatima");
    expect(next.cardTitle).toBe(headline);
    // The card looks the same as before the run.
    expect(renderMusicLyricsHtml(next)).toContain(`>${headline.replace(/\.\./, "..")}</div>`);
    // A card title the editor already wrote is kept.
    expect(applyLyricsResult({ ...config, cardTitle: "Judul kartu" }, { status: "ready", lines: [], titleFallback: { typed: headline, used: "Fatima", via: "cleaned" } }).cardTitle).toBe("Judul kartu");
  });
});
