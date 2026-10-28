import { describe, expect, test } from "bun:test";
import {
  MUSIC_LAYOUTS, MUSIC_LAYOUT_DEFAULTS, MUSIC_OUTPUT_KEYS, brandRenderAssets, effectiveLyricLines, getBuiltInTemplateDefaults, isMusicLayout, isMusicLyrics, isMusicTemplate,
  musicLayoutAssDocument, musicLayoutInputs, musicLayoutLyricsHtml, musicLayoutMediaBox, musicLayoutMeasureRequests, musicLayoutOverlayFonts, musicLayoutVideoFilter, nowPlayingProgress,
  creditsOpacity, vinylAngle, vinylLabelBox, pickTemplateDefaultConfig, renderMusicLayoutHtml, resolveMusicLayout, resolveMusicTemplate, resolveTemplateConfig, templateIdForSlug,
  templateRegistry, templateSlug, validateMusicLayout, validateMusicTemplate, validateTemplateDefaultConfig, breakPieces, estimateMeasure, measureFromTable, lyricMeaningHeadline,
  normalizeBrand, EMPTY_BRAND,
} from "../packages/template-engine/src";
import { VIDEO_OUTPUT_TEMPLATES, templatesForFormat } from "../apps/web/src/lib/output-formats";
import { MOKULTUR } from "./helpers/mokultur-brand";

const LINES = [
  { start: 0.2, end: 2, text: "ただ刷り込まれたビジョン", romanized: "Tada surikomareta bijon" },
  { start: 2, end: 4.5, text: "この世界は非現実", romanized: "Kono sekai wa higenjitsu", romanizedParts: [{ text: "この", romanized: "Kono" }, { text: "世界", romanized: "sekai" }, { text: "は", romanized: "wa" }, { text: "非現実", romanized: "higenjitsu" }], translation: "Dunia ini tidak nyata" },
  { start: 4.5, end: 6, text: "無限遠点 価値観を今" },
];
const SONG = { songTitle: "Fatima", songArtist: "Kanako Itou", creditLine: "© Label · Lirik: LRCLIB", lyrics: { status: "ready", lines: LINES } };
const config = (slug: string, extra: Record<string, unknown> = {}) => resolveMusicLayout({ layoutStyle: slug, ...SONG, ...extra });

describe("music layouts: registry and template bank", () => {
  test("five bank templates with their own ids and slugs, apart from Music", () => {
    expect(MUSIC_LAYOUTS.map((l) => [l.id, l.slug])).toEqual([
      ["tmpl_music_now_playing", "music-now-playing"], ["tmpl_music_big_lyrics", "music-big-lyrics"], ["tmpl_music_vinyl", "music-vinyl"],
      ["tmpl_music_anime_credit", "music-anime-credit"], ["tmpl_music_lyric_meaning", "music-lyric-meaning"],
    ]);
    for (const layout of MUSIC_LAYOUTS) {
      expect(templateRegistry.get(layout.slug)).toMatchObject({ id: layout.id, type: "video", dimensions: { width: 1080, height: 1920 } });
      expect([templateIdForSlug(layout.slug), templateSlug(layout.id)]).toEqual([layout.id, layout.slug]);
      expect([isMusicLayout(layout.id), isMusicLayout(layout.slug), isMusicTemplate(layout.id), isMusicLyrics(layout.id)]).toEqual([true, true, true, false]);
      expect(VIDEO_OUTPUT_TEMPLATES.some((t) => t.id === layout.id)).toBe(true);
    }
    // A workspace offers only what it enabled.
    expect(templatesForFormat("video", [{ id: "tmpl_music_vinyl", name: "Mokultur Music · Vinyl", isActive: true }, { id: "tmpl_music_now_playing", isActive: false }])).toEqual([{ id: "tmpl_music_vinyl", name: "Mokultur Music · Vinyl" }]);
    expect(isMusicLayout("mokultur-music-lyrics")).toBe(false);
  });

  test("template defaults carry the design, never the song, credit, lyrics or per-output texts", () => {
    for (const layout of MUSIC_LAYOUTS) {
      const defaults = getBuiltInTemplateDefaults(layout.id);
      expect(defaults.layoutStyle).toBe(layout.slug);
      for (const key of MUSIC_OUTPUT_KEYS) expect(defaults[key]).toBeUndefined();
      expect(validateTemplateDefaultConfig(defaults)).toBeNull();
      const picked = pickTemplateDefaultConfig({ ...MUSIC_LAYOUT_DEFAULTS[layout.kind], boxWidth: 700, logoTop: 120, songTitle: "x", note: "y" });
      expect([picked.boxWidth, picked.logoTop, picked.songTitle, picked.note, picked.lyricsFontFamily]).toEqual([700, 120, undefined, undefined, MUSIC_LAYOUT_DEFAULTS[layout.kind].lyricsFontFamily]);
      expect(validateTemplateDefaultConfig({ ...defaults, boxWidth: 5000 })).toContain("Lebar");
    }
  });

  test("the workspace brand's highlight is the accent; an empty brand keeps the layout's own", () => {
    for (const layout of MUSIC_LAYOUTS) {
      expect(resolveTemplateConfig(layout.id, undefined, undefined, MOKULTUR).accentColor).toBe("#F1FF32");
      expect(resolveMusicLayout({}, layout.id, normalizeBrand({ ...EMPTY_BRAND, highlight: "#ff0066" }, "Lain")).accentColor).toBe("#FF0066");
      expect(resolveMusicLayout({}, layout.id, normalizeBrand(EMPTY_BRAND, "Kosong")).accentColor).toBe("#F1FF32");
    }
  });
});

describe("music layouts: validation", () => {
  for (const layout of MUSIC_LAYOUTS) {
    test(`${layout.kind}: defaults, ranges, texts and the credit guard`, () => {
      const c = config(layout.slug);
      expect(validateMusicLayout(c)).toBeNull();
      expect(validateMusicLayout(c, { forRender: true })).toBeNull();
      expect(validateMusicTemplate(c, { forRender: true })).toBeNull();
      expect(resolveMusicTemplate({ layoutStyle: layout.slug }).layoutStyle).toBe(layout.slug);
      expect(validateMusicLayout({ ...c, creditLine: " " }, { forRender: true })).toBe("Isi baris kredit/sumber lagu sebelum render.");
      expect(validateMusicLayout({ ...c, lyrics: { status: "pending", lines: [] } }, { forRender: true })).toContain("Generate lirik");
      expect(validateMusicLayout({ ...c, boxWidth: 100 })).toContain("Lebar");
      expect(validateMusicLayout({ ...c, accentColor: "red" })).toContain("hex");
      expect(validateMusicLayout({ ...c, lyricsFontFamily: "Comic Sans" })).toBe("Font lirik: pilihan tidak valid.");
      expect(validateMusicLayout({ ...c, note: "x".repeat(301) })).toContain("note");
      expect(validateMusicLayout({ ...c, height: 1350 })).toContain("1080 × 1920");
      expect(validateMusicLayout({ ...c, boxX: 540, boxWidth: 1080 })).toBeNull();
      expect(validateMusicLayout({ ...c, boxTop: 1800, boxWidth: 1080 })).toBeNull();
      expect(validateMusicLayout({ ...c, lyrics: { status: "ready", lines: [{ start: 2, end: 1, text: "x" }] } })).toContain("waktu");
      // Music's own validator is untouched by the layouts.
      expect(validateMusicTemplate({ layoutStyle: "mokultur-music-lyrics", creditLine: "x" }, { forRender: true })).toBeNull();
    });
  }
  test("the layout must be known", () => {
    expect(validateMusicLayout({ layoutStyle: "music-cassette" })).toBe("Layout musik tidak dikenal.");
  });
});

describe("music layouts: overlay HTML", () => {
  const assets = brandRenderAssets(MOKULTUR);
  test("each layer shows only itself; logos and footer come from the brand", () => {
    for (const layout of MUSIC_LAYOUTS) {
      const c = config(layout.slug, { cardTitle: "Opening yang bikin **dada sesak**", seriesName: "Steins;Gate 0", originalTitle: "ファティマ", note: "Catatan" });
      const all = renderMusicLayoutHtml(c, "all", assets, { duration: 90 });
      expect(all).toContain("/logos/logo-mokultur.png");
      expect(all).not.toMatch(/fonts\.(googleapis|gstatic)\.com/);
      expect(all).not.toContain("<script");
      const over = renderMusicLayoutHtml(c, "over", assets);
      expect(over).toContain('data-part="under" style="visibility:hidden"');
      expect(over).not.toContain('data-part="over" style="visibility:hidden"');
      const none = renderMusicLayoutHtml(c, "over", brandRenderAssets(normalizeBrand(EMPTY_BRAND, "Media Baru")));
      expect(none).not.toMatch(/logo-mokultur|@mokultur/);
    }
  });
  test("design texts", () => {
    const np = renderMusicLayoutHtml(config("music-now-playing", { songAlbum: "Steins;Gate 0 OP" }), "all", assets, { duration: 90 });
    expect(np).toContain(">Fatima<");
    expect(np).toContain("Kanako Itou · Steins;Gate 0 OP");
    expect(np).toContain(">1:30<");
    expect(renderMusicLayoutHtml(config("music-big-lyrics"), "all", assets)).toContain("Fatima — Kanako Itou");
    const vinyl = renderMusicLayoutHtml(config("music-vinyl", { cardTitle: "Opening **dada sesak**" }), "all", assets);
    expect(vinyl).toMatch(/<span style="background:#F1FF32[^>]*>dada sesak<\/span>/);
    const anime = renderMusicLayoutHtml(config("music-anime-credit", { seriesName: "Steins;Gate 0", themeType: "ending" }), "all", assets);
    expect(anime).toContain("ENDING THEME");
    expect(anime).toContain("writing-mode:vertical-rl");
    expect(anime).toContain(">Fatima<"); // no originalTitle: the song title
    expect(renderMusicLayoutHtml(config("music-anime-credit", { originalTitle: "ファティマ" }), "all", assets)).toContain(">ファティマ<");
    expect(musicLayoutOverlayFonts(config("music-anime-credit", { originalTitle: "ファティマ" }))).toEqual(["Noto Serif JP", "Noto Sans JP"]);
    expect(lyricMeaningHeadline(config("music-lyric-meaning"))).toBe("Lagu **Fatima** dari **Kanako Itou**");
    const meaning = renderMusicLayoutHtml(config("music-lyric-meaning", { note: "Catatan tim" }), "all", assets);
    expect(meaning).toContain('<b style="font-weight:800">Fatima</b>');
    expect(meaning).toContain("Arti Lirik");
    expect(meaning).toContain("Catatan tim");
    expect(meaning).toContain("/logos/footer-mokultur.png");
    // A colour that is not hex never reaches the HTML: the layout's own accent is drawn instead.
    const unsafe = renderMusicLayoutHtml({ ...config("music-vinyl"), accentColor: "x;}</style><script>x()</script>" }, "all", assets);
    expect(unsafe).not.toContain("<script>");
    expect(unsafe).toContain(resolveMusicLayout(config("music-vinyl")).accentColor);
    expect(() => renderMusicLayoutHtml({ ...config("music-vinyl"), lyricsVisible: "x" }, "all", assets)).toThrow();
  });
});

describe("music layouts: ffmpeg graph", () => {
  test("clip frames, masks and animated parts per layout, ending in [out] after the lyrics", () => {
    const ass = "ass='/tmp/l.ass'";
    const np = config("music-now-playing");
    expect(musicLayoutInputs(np)).toEqual(["mask", "knob"]);
    const npGraph = musicLayoutVideoFilter(np, 90, ass);
    expect(npGraph).toContain("crop=w='min(iw,ih*1.000000)'");
    expect(npGraph).toContain("scale=860:860:flags=lanczos");
    expect(npGraph).toContain("[3:v]format=gray,scale=860:860[clipmask]");
    // A strong blur is drawn at a quarter of the size (blurBackdropFilter): 40 → 10 at 270 × 480.
    expect(npGraph).toContain("scale=270:480:force_original_aspect_ratio=increase,crop=270:480,boxblur=10:2,scale=1080:1920:flags=bilinear");
    expect(npGraph).toContain("overlay=x='860*min(1,t/90)-860'");
    expect(npGraph).toContain("[4:v]overlay=x='110+860*min(1,t/90)-13':y=1328");
    expect(npGraph.endsWith(`[branded]${ass}[out]`)).toBe(true);
    expect(musicLayoutInputs(config("music-now-playing", { boxRadius: 0, showProgress: false }))).toEqual([]);

    const big = musicLayoutVideoFilter(config("music-big-lyrics"), 10);
    expect(musicLayoutInputs(config("music-big-lyrics"))).toEqual([]);
    expect(big).toContain("scale=1080:608:flags=lanczos");
    expect(big.endsWith("[branded]null[out]")).toBe(true);

    const vinyl = config("music-vinyl");
    expect(musicLayoutInputs(vinyl)).toEqual(["record", "labelMask"]);
    const label = vinylLabelBox(vinyl);
    expect([label.width % 2, (label.left - musicLayoutMediaBox(vinyl).left) % 2]).toEqual([0, 0]);
    expect(musicLayoutVideoFilter(vinyl, 10)).toContain("rotate=a='2*PI*t/20':c=none:ow=780:oh=780");
    expect(musicLayoutVideoFilter({ ...vinyl, secondsPerTurn: 0 }, 10)).not.toContain("rotate=");
    expect(vinylAngle(vinyl, 5)).toBe(90);

    const anime = config("music-anime-credit");
    expect(musicLayoutInputs(anime)).toEqual(["credits"]);
    expect(musicLayoutMediaBox(anime)).toEqual({ left: 0, top: 740, width: 1080, height: 452 });
    expect(musicLayoutVideoFilter(anime, 10)).toContain("[3:v]format=yuva420p,fade=t=in:st=0.3:d=1.2:alpha=1[credits]");
    expect([creditsOpacity(anime, 0.3), creditsOpacity(anime, 0.9), creditsOpacity(anime, 3)].map((v) => Number(v.toFixed(6)))).toEqual([0, 0.5, 1]);

    const meaning = config("music-lyric-meaning");
    expect(musicLayoutInputs(meaning)).toEqual(["mask"]);
    expect(musicLayoutMediaBox(meaning)).toEqual({ left: 30, top: 560, width: 1020, height: 574 });
  });
  test("moved and resized frames stay on even pixels, as overlay places them", () => {
    const box = musicLayoutMediaBox(config("music-now-playing", { boxWidth: 733, boxX: 37, boxTop: 301 }));
    expect([box.left % 2, box.top % 2, box.width % 2, box.height % 2]).toEqual([0, 0, 0, 0]);
    // The progress the preview draws is the graph's: fill offset and knob rounded like overlay.
    const p = nowPlayingProgress(config("music-now-playing"), 45, 90);
    expect([p.fillX, p.fillWidth, p.knobLeft, p.elapsed, p.total]).toEqual([-430, 426, 526, "0:45", "1:30"]);
    expect(nowPlayingProgress(config("music-now-playing"), 1 / 3, 90).fillX).toBe(-856);
  });
});

describe("music layouts: lyrics", () => {
  test("Now Playing, Vinyl and Anime Credit burn the Music lyric block; Now Playing adds its clock", () => {
    const np = musicLayoutAssDocument(config("music-now-playing", { lyricsKaraokeRomanized: true }), 6)!;
    expect(np).toContain("Style: Default,Noto Sans JP,88,");
    expect(np).toContain("\\kt0"); // karaoke romaji
    expect(np.match(/^Dialogue: 2,.*\\fnInter.*$/gm)?.length).toBe(6);
    expect(np).toContain("\\pos(110,1358)");
    const anime = musicLayoutAssDocument(config("music-anime-credit", { lyricsKaraokeRomanized: true }), 6)!;
    expect(anime).toContain("Style: Default,Noto Serif JP,95,");
    expect(anime).toMatch(/\\i1\\1c/); // italic romaji
    const html = musicLayoutLyricsHtml(config("music-anime-credit"), effectiveLyricLines(config("music-anime-credit"), 6), 3);
    expect(html).toContain("font-style:italic");
    expect(musicLayoutAssDocument(config("music-vinyl", { lyricsVisible: false }), 6)).toBeNull();
  });
  test("Big Lyrics: the line with its neighbours, moving up into place", () => {
    const c = config("music-big-lyrics", { lyricsKaraokeRomanized: true });
    const ass = musicLayoutAssDocument(c, 6)!;
    const events = ass.split("\n").filter((line) => line.startsWith("Dialogue: 1,0:00:02.00"));
    // Line 2, its romaji and translation, the line before and the one after (fading in).
    expect(events.length).toBe(5);
    expect(events.every((event) => /\\move\(540,\d+,540,\d+,0,300\)/.test(event))).toBe(true);
    expect(events.filter((event) => event.includes("\\fad(300,0)")).length).toBe(1);
    expect(events.filter((event) => event.includes("\\alpha&HA6&")).length).toBe(2);
    expect(ass).toContain("\\q2");
    const html = musicLayoutLyricsHtml(c, effectiveLyricLines(c, 6), 2.15);
    expect(html).toContain("transform:translateY(40.00px)"); // half-way through the move
    expect(musicLayoutLyricsHtml(c, effectiveLyricLines(c, 6), 3)).not.toContain("translateY");
  });
  test("Lyric Meaning: left aligned, the meaning in rounded boxes sized by the measured text", () => {
    const c = config("music-lyric-meaning");
    const requests = musicLayoutMeasureRequests(c, 6);
    expect(requests.some(([text]) => text === '"Dunia ini tidak nyata"')).toBe(true);
    const measure = measureFromTable(requests.map(([text, font]) => [text, font, text === '"Dunia ini tidak nyata"' ? 500 : 100]));
    const ass = musicLayoutAssDocument(c, 6, measure)!;
    expect(ass).toMatch(/Dialogue: 0,0:00:02.00,0:00:04.50,.*\\an7\\pos\(70,\d+\).*\\p1}m 12 0 l 528 0/);
    expect(ass).toContain("\\an7\\pos(90,");
    const html = musicLayoutLyricsHtml(c, effectiveLyricLines(c, 6), 3, measure);
    expect(html).toContain("width:540px");
    expect(html).toContain("border-radius:12px;background:#F1FF32");
  });
  test("rows are balanced and fit", () => {
    const pieces = "a long english line that needs two rows to fit nicely".split(/(?<=\s)/).map((text) => ({ text }));
    const rows = breakPieces(pieces, { family: "Noto Sans JP", size: 145, bold: true }, 940, estimateMeasure);
    expect(rows.length).toBeGreaterThan(1);
    expect(rows.every((row) => !/\s$/.test(row[row.length - 1].text))).toBe(true);
    expect(rows.flat().map((p) => p.text).join(" ").replace(/\s+/g, " ")).toBe("a long english line that needs two rows to fit nicely");
  });
});
