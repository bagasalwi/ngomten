import { expect, test } from "bun:test";
import { createRequire } from "node:module";
import { mkdir, mkdtemp, readFile, writeFile } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join, resolve } from "node:path";
import {
  LYRICS_FONTS, buildAssDocument, effectiveLyricLines, lyricsFontFaceCss, musicLyricsAssOptions, musicLyricsAssStyle, musicLyricsBlockHtml, resolveMusicLyrics, assFilter,
} from "../packages/template-engine/src";
import { BUNDLED_LIBASS_FONTS_DIR } from "../apps/video-renderer/src/libass-fonts";
const { chromium } = createRequire(new URL("../apps/web/package.json", import.meta.url))("playwright");

/**
 * Lyric font parity: the preview lyric block (musicLyricsBlockHtml with the WOFF2 fonts the editor
 * loads) against a frame of the libass burn-in (the same ASS the renderer writes, the TTFs in the
 * fontsdir), for a Japanese line with romaji and translation in every lyric font, with karaoke on
 * the line and the romaji, mid-sweep. Compares the ink boxes of the white text and of the
 * highlighted (sung) text. MUSIC_FONT_PARITY_EVIDENCE keeps both images, a side-by-side and numbers.
 */
const T = 1.5;
const PARTS = [{ text: "その", romanized: "Sono" }, { text: "一言", romanized: "hitokoto" }, { text: "で", romanized: "de" }, { text: "全て", romanized: "subete" }, { text: "が", romanized: "ga" }, { text: "分かった", romanized: "wakatta" }];
const LINE = { start: 0.5, end: 3.5, text: "その一言で全てが分かった", romanized: "Sono hitokoto de subete ga wakatta", romanizedParts: PARTS, translation: "Dengan satu kata itu aku mengerti" };
const WORDS_LINE = { ...LINE, words: [..."その一言で全てが分かった"].map((text, i) => ({ start: 0.5 + i * 0.22, end: 0.72 + i * 0.22, text })) };
const MIXED_LINE = { start: 0.5, end: 3.5, text: "Run to you 夜に駆ける", romanized: "Run to you yoru ni kakeru", translation: "Berlari padamu di malam" };
const BASE = { songTitle: "Parity", creditLine: "© Test", lyricsKaraoke: true, lyricsKaraokeRomanized: true };
const CASES = [
  ...LYRICS_FONTS.map((font) => ({ name: `${font.stem ?? "Inter"}-karaoke-romaji`, font: font.family, line: LINE, japaneseFallback: font.family === "Inter" })),
  { name: "NotoSansJP-word-timings", font: "Noto Sans JP", line: WORDS_LINE, japaneseFallback: false },
  { name: "Poppins-mixed-latin-japanese", font: "Poppins", line: MIXED_LINE, japaneseFallback: false },
  { name: "ZenMaruGothic-plain-bold-off", font: "Zen Maru Gothic", line: LINE, japaneseFallback: false, extra: { lyricsKaraoke: false, lyricsBold: false } },
];

type Box = { left: number; top: number; width: number; height: number };
const run = async (args: string[]) => {
  const child = Bun.spawn(args, { stdout: "pipe", stderr: "pipe" });
  const [out, err, code] = await Promise.all([new Response(child.stdout).arrayBuffer(), new Response(child.stderr).text(), child.exited]);
  if (code) throw new Error(`${args[0]} failed: ${err}`);
  return Buffer.from(out);
};
const rgb = (file: string) => run(["ffmpeg", "-v", "error", "-i", file, "-frames:v", "1", "-pix_fmt", "rgb24", "-f", "rawvideo", "pipe:1"]);
function ink(pixels: Buffer, match: (r: number, g: number, b: number) => boolean): Box | null {
  let x0 = Infinity, y0 = Infinity, x1 = -Infinity, y1 = -Infinity;
  for (let y = 0; y < 1920; y++) for (let x = 0; x < 1080; x++) {
    const i = (y * 1080 + x) * 3;
    if (match(pixels[i], pixels[i + 1], pixels[i + 2])) { x0 = Math.min(x0, x); y0 = Math.min(y0, y); x1 = Math.max(x1, x); y1 = Math.max(y1, y); }
  }
  return x1 < 0 ? null : { left: x0, top: y0, width: x1 - x0 + 1, height: y1 - y0 + 1 };
}
const delta = (a: Box | null, b: Box | null) => (!a || !b ? (a === b ? 0 : Infinity) : Math.max(Math.abs(a.left - b.left), Math.abs(a.top - b.top), Math.abs(a.left + a.width - b.left - b.width), Math.abs(a.top + a.height - b.top - b.height)));
const white = (r: number, g: number, b: number) => r > 200 && g > 200 && b > 200;
const sung = (r: number, g: number, b: number) => r > 190 && g > 200 && b < 110;
const BG = "#3A4A5C";

test("lyric fonts and karaoke romaji: the preview and the MP4 put the same text in the same place", async () => {
  const evidence = process.env.MUSIC_FONT_PARITY_EVIDENCE || await mkdtemp(join(tmpdir(), "music-font-parity-"));
  await mkdir(evidence, { recursive: true });
  const work = await mkdtemp(join(tmpdir(), "music-font-parity-work-"));
  const video = join(work, "bg.mp4");
  await run(["ffmpeg", "-y", "-v", "error", "-f", "lavfi", "-i", `color=c=0x${BG.slice(1)}:s=1080x1920:r=30:d=2`, "-c:v", "libx264", "-preset", "ultrafast", "-pix_fmt", "yuv444p", "-qp", "0", video]);
  const browser = await chromium.launch({ headless: true, ...(process.env.CHROME_PATH ? { executablePath: process.env.CHROME_PATH } : {}), args: ["--no-sandbox"] });
  const results: Record<string, any> = {};
  try {
    const page = await browser.newPage({ viewport: { width: 1080, height: 1920 }, deviceScaleFactor: 1 });
    const fontRoot = resolve("apps/web/static/fonts");
    await page.route("http://parity.test/**", async (route: any) => {
      const path = new URL(route.request().url()).pathname;
      if (path.startsWith("/fonts/")) return route.fulfill({ body: await readFile(join(fontRoot, path.slice(7))), contentType: "font/woff2" });
      return route.fulfill({ body: "<!doctype html><html><body></body></html>", contentType: "text/html" });
    });
    await page.goto("http://parity.test/");
    for (const item of CASES) {
      const config = resolveMusicLyrics({ ...BASE, lyricsFontFamily: item.font, ...(item as any).extra, lyrics: { status: "ready", lines: [item.line] } });
      const lines = effectiveLyricLines(config, 2);
      // Preview: the editor's lyric block over a flat background, with the fonts the editor loads.
      const faces = `@font-face{font-family:Inter;src:url('/fonts/InterVariable.woff2') format('woff2');font-weight:100 900}${lyricsFontFaceCss(item.font)}${item.font === "Poppins" ? lyricsFontFaceCss("Noto Sans JP") : ""}`;
      await page.setContent(`<!doctype html><html><head><style>${faces}html,body{margin:0;width:1080px;height:1920px;background:${BG};overflow:hidden}</style></head><body><div style="position:absolute;inset:0">${musicLyricsBlockHtml(config, lines, T)}</div></body></html>`);
      await page.evaluate(async (family: string) => {
        await Promise.all([400, 700].flatMap((w) => [document.fonts.load(`${w} 40px '${family}'`, "夜A"), document.fonts.load(`${w} 40px 'Noto Sans JP'`, "夜A"), document.fonts.load(`${w} 40px Inter`, "A")]));
        await document.fonts.ready;
      }, item.font);
      const previewPng = join(evidence, `${item.name}-preview.png`);
      await page.screenshot({ path: previewPng });
      // MP4: the ASS the renderer writes, burned in by libass with the bundled fontsdir.
      const ass = join(work, `${item.name}.ass`), mp4 = join(work, `${item.name}.mp4`), frame = join(evidence, `${item.name}-mp4.png`);
      await writeFile(ass, buildAssDocument(lines, musicLyricsAssStyle(config), musicLyricsAssOptions(config)));
      await run(["ffmpeg", "-y", "-v", "error", "-i", video, "-vf", assFilter(ass, BUNDLED_LIBASS_FONTS_DIR), "-c:v", "libx264", "-preset", "ultrafast", "-qp", "0", "-pix_fmt", "yuv444p", mp4]);
      await run(["ffmpeg", "-y", "-v", "error", "-ss", String(T), "-i", mp4, "-frames:v", "1", frame]);
      await run(["ffmpeg", "-y", "-v", "error", "-i", previewPng, "-i", frame, "-filter_complex", "[0:v]crop=1080:700:0:900[a];[1:v]crop=1080:700:0:900[b];[a][b]hstack", join(evidence, `${item.name}-side-by-side.png`)]);
      const [p, m] = [await rgb(previewPng), await rgb(frame)];
      const text = { preview: ink(p, white), mp4: ink(m, white) }, hi = { preview: ink(p, sung), mp4: ink(m, sung) };
      results[item.name] = { font: item.font, text: { ...text, delta: delta(text.preview, text.mp4) }, highlight: { ...hi, delta: delta(hi.preview, hi.mp4) }, japaneseFallback: item.japaneseFallback };
    }
  } finally {
    await browser.close();
    await writeFile(join(evidence, "parity.json"), JSON.stringify(results, null, 2));
  }
  console.log(Object.entries(results).map(([name, r]) => `${name}: text Δ${r.text.delta}px, highlight Δ${r.highlight.delta}px`).join("\n"));
  for (const [name, r] of Object.entries(results)) {
    // Inter has no Japanese: libass and Chromium each fall back to a system font, so it is reported only.
    if (r.japaneseFallback) continue;
    expect({ name, text: r.text.delta <= 4 }).toEqual({ name, text: true });
    if (r.highlight.mp4 || r.highlight.preview) expect({ name, highlight: r.highlight.delta <= 8 }).toEqual({ name, highlight: true });
  }
}, 400000);
