import { expect, test } from "bun:test";
import { createRequire } from "node:module";
import { writeFile, unlink, mkdir, mkdtemp, readFile } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join, resolve } from "node:path";
import { parseByteRange } from "../apps/web/src/lib/http-range";
import { MUSIC_LAYOUTS, musicLayoutMediaBox, nowPlayingPlayer, resolveMusicLayout, vinylLabelBox, type MusicLayoutKind } from "../packages/template-engine/src";
import { captureMusicLayout, prepareMusicLayoutRender } from "../apps/video-renderer/src/music-layouts";
import { MOKULTUR, mokulturFileAssets } from "./helpers/mokultur-brand";
import { viteAliases } from "./helpers/vite-aliases";
const { chromium } = createRequire(new URL("../apps/web/package.json", import.meta.url))("playwright");

/**
 * Preview vs MP4 for every music layout, each with a moved or resized element, karaoke romaji
 * and a Japanese lyric font: the editor (CanvaEditor in Vite, the clip served with ranges, seeked
 * to a frame) against that frame of the real render (Chromium capture + ffmpeg graph + libass).
 * Compares ink boxes per part: the clip (magenta | green halves), the lyric text and its sung
 * highlight, and the design's moving part (progress knob, turning label, fading credits, the line
 * moving up, the meaning box). MUSIC_LAYOUT_PARITY_EVIDENCE keeps frames, previews,
 * side-by-sides and the numbers.
 */
const PORT = 3147;
type Box = { left: number; top: number; width: number; height: number };
type Rgb = (r: number, g: number, b: number) => boolean;
const LINES = [
  { start: 0, end: 1, text: "ただ刷り込まれた", romanized: "Tada surikomareta" },
  { start: 1, end: 3, text: "この世界は非現実", romanized: "Kono sekai wa higenjitsu", romanizedParts: [{ text: "この", romanized: "Kono" }, { text: "世界", romanized: "sekai" }, { text: "は", romanized: "wa" }, { text: "非現実", romanized: "higenjitsu" }], translation: "Dunia ini tidak nyata" },
  { start: 3, end: 4, text: "無限遠点 価値観を今" },
];
const SONG = { songTitle: "Fatima", songArtist: "Kanako Itou", creditLine: "© Label · Lirik: LRCLIB", seriesName: "Steins;Gate 0", originalTitle: "ファティマ", note: "Catatan tim untuk baris ini.", mediaAssetId: "fixture", lyricsKaraoke: true, lyricsKaraokeRomanized: true, lyrics: { status: "ready", requestId: "r0", lines: LINES } };
/** Moved or resized elements, a Japanese lyric font and karaoke romaji in every case. */
const CASES: Record<MusicLayoutKind, Record<string, unknown>> = {
  "now-playing": { boxWidth: 760, boxX: 40, boxTop: 260, lyricsFontFamily: "M PLUS Rounded 1c", lyricsFontSize: 96, lyricsMarginV: 170 },
  "big-lyrics": { boxWidth: 900, boxTop: 260, lyricsY: 1250, lyricsFontFamily: "Noto Sans JP", lyricsRomajiColor: "#FFFFFF" },
  vinyl: { boxWidth: 700, boxTop: 520, labelRatio: 0.5, lyricsFontFamily: "Zen Maru Gothic", titleTop: 1290 },
  "anime-credit": { boxWidth: 960, boxTop: 760, creditX: 120, creditTop: 200, lyricsFontFamily: "Noto Serif JP" },
  "lyric-meaning": { boxWidth: 900, boxTop: 600, lyricsY: 1250, noteTop: 1640, lyricsFontFamily: "Noto Sans JP", lyricsKaraoke: true, lyricsHighlightColor: "#FF0000" },
};
const T = 1.5, FRAME = 45;

const run = async (args: string[]) => {
  const child = Bun.spawn(args, { stdout: "pipe", stderr: "pipe" });
  const [out, err, code] = await Promise.all([new Response(child.stdout).arrayBuffer(), new Response(child.stderr).text(), child.exited]);
  if (code) throw new Error(`${args[0]} failed: ${err.slice(-1500)}`);
  return Buffer.from(out);
};
const rgb = (file: string) => run(["ffmpeg", "-v", "error", "-i", file, "-vf", "scale=1080:1920:flags=lanczos", "-frames:v", "1", "-pix_fmt", "rgb24", "-f", "rawvideo", "pipe:1"]);
function ink(pixels: Buffer, win: Box, match: Rgb): Box | null {
  let x0 = Infinity, y0 = Infinity, x1 = -Infinity, y1 = -Infinity;
  for (let y = Math.max(0, Math.floor(win.top)); y < Math.min(1920, Math.ceil(win.top + win.height)); y++) {
    for (let x = Math.max(0, Math.floor(win.left)); x < Math.min(1080, Math.ceil(win.left + win.width)); x++) {
      const i = (y * 1080 + x) * 3;
      if (match(pixels[i], pixels[i + 1], pixels[i + 2])) { x0 = Math.min(x0, x); y0 = Math.min(y0, y); x1 = Math.max(x1, x); y1 = Math.max(y1, y); }
    }
  }
  return x1 < 0 ? null : { left: x0, top: y0, width: x1 - x0 + 1, height: y1 - y0 + 1 };
}
function mean(pixels: Buffer, win: Box): number {
  let sum = 0, n = 0;
  for (let y = win.top; y < win.top + win.height; y += 2) for (let x = win.left; x < win.left + win.width; x += 2) { const i = (y * 1080 + x) * 3; sum += pixels[i] + pixels[i + 1] + pixels[i + 2]; n++; }
  return sum / n / 3;
}
const delta = (a: Box, b: Box) => Math.max(Math.abs(a.left - b.left), Math.abs(a.top - b.top), Math.abs(a.left + a.width - b.left - b.width), Math.abs(a.top + a.height - b.top - b.height));
const grow = (b: Box, m: number): Box => ({ left: b.left - m, top: b.top - m, width: b.width + 2 * m, height: b.height + 2 * m });
const clipInk: Rgb = (r, g, b) => (r > 170 && g < 90 && b > 170) || (g > 170 && r < 90 && b < 90);
const greenInk: Rgb = (r, g, b) => g > 170 && r < 90 && b < 90;
const white: Rgb = (r, g, b) => Math.min(r, g, b) > 200;
const yellow: Rgb = (r, g, b) => r > 190 && g > 200 && b < 110;
const dark: Rgb = (r, g, b) => Math.max(r, g, b) < 70;
const red: Rgb = (r, g, b) => r > 180 && g < 80 && b < 80;

test("music layouts: the preview and the MP4 draw the same frame", async () => {
  const evidence = process.env.MUSIC_LAYOUT_PARITY_EVIDENCE || await mkdtemp(join(tmpdir(), "music-layouts-parity-"));
  await mkdir(evidence, { recursive: true });
  const work = await mkdtemp(join(tmpdir(), "music-layouts-parity-work-"));
  const root = resolve("apps/web");
  const video = join(work, "clip.mp4");
  await run(["ffmpeg", "-y", "-v", "error", "-f", "lavfi", "-i", "color=c=0xFF00FF:s=1280x720:r=30:d=4", "-f", "lavfi", "-i", "sine=frequency=440:duration=4",
    "-vf", "drawbox=x=640:y=0:w=640:h=720:color=0x00FF00:t=fill", "-c:v", "libx264", "-preset", "ultrafast", "-pix_fmt", "yuv420p", "-c:a", "aac", "-shortest", video]);
  const files = ["ml-parity.html", "ml-parity.ts", "ml-parity.vite.ts"].map((name) => resolve(root, name));
  await writeFile(files[2], `import { defineConfig } from "vite"; import { svelte } from "@sveltejs/vite-plugin-svelte"; import tailwindcss from "@tailwindcss/vite"; export default defineConfig({publicDir:"static",plugins:[tailwindcss(),svelte({configFile:false})],resolve:{alias:${JSON.stringify(viteAliases(root))}},server:{host:"127.0.0.1",port:${PORT},strictPort:true}});`);
  await writeFile(files[0], '<html><head><meta name="viewport" content="width=device-width,initial-scale=1"><link href="/fonts/google/app.css" rel="stylesheet"></head><body><div id="app"></div><script type="module" src="/ml-parity.ts"></script></body></html>');
  await writeFile(files[1], `
    import { mount } from 'svelte';
    import { writable } from 'svelte/store';
    import CanvaEditor from './src/lib/components/CanvaEditor.svelte';
    import './src/app.css';
    const { templateId, config } = JSON.parse(decodeURIComponent(location.hash.slice(1)));
    mount(CanvaEditor, { target: document.getElementById('app')!, props: {
      content: { id: 'fixture', title: 'Parity' }, output: { id: 'fixture-output', type: 'video', templateId, config },
      assets: [{ id: 'fixture', storageKey: 'parity-fixture.mp4', type: 'video', width: 1280, height: 720, duration: 4 }], captions: [],
      templates: [{ id: templateId, defaultConfig: {} }], onSave: async () => {}, onRender: async () => {},
    }, context: new Map([[Symbol.for('ngomten.workspace-brand'), writable(${JSON.stringify(MOKULTUR)})]]) });
  `);
  const server = Bun.spawn([process.execPath, "x", "vite", "--config", "ml-parity.vite.ts", "--port", String(PORT)], { cwd: root, stdout: "ignore", stderr: "ignore" });
  const browser = await chromium.launch({ headless: true, ...(process.env.CHROME_PATH ? { executablePath: process.env.CHROME_PATH } : {}), args: ["--no-sandbox"] });
  const brand = await mokulturFileAssets();
  const summary: Record<string, unknown> = {};
  try {
    for (let attempt = 0; attempt < 60; attempt++) {
      try { if ((await fetch(`http://127.0.0.1:${PORT}/ml-parity.html`)).ok) break; } catch {}
      await Bun.sleep(500);
    }
    const videoBytes = await readFile(video);
    for (const layout of MUSIC_LAYOUTS) {
      const raw = { layoutStyle: layout.slug, ...SONG, ...CASES[layout.kind] };
      const config = resolveMusicLayout(raw, layout.id, MOKULTUR);
      const times = layout.kind === "big-lyrics" ? [1.1, T] : layout.kind === "anime-credit" ? [0.6, T] : [T];
      // 1. Render path.
      const dir = await mkdtemp(join(work, `${layout.kind}-`));
      const capture = await captureMusicLayout(browser, config, dir, brand, 4);
      const mp4 = join(dir, "out.mp4");
      await run(["ffmpeg", ...await prepareMusicLayoutRender({ input: video, isVideo: true, capture, output: mp4, tmpDir: dir, config, duration: 4, crf: 16, preset: "veryfast" })]);

      // 2. Editor preview, sharp (3× density), seeked to the same frame times.
      const context = await browser.newContext({ viewport: { width: 1440, height: 2400 }, deviceScaleFactor: 3 });
      await context.route("**/api/storage/parity-fixture.mp4", (route: any) => {
        const range = parseByteRange(route.request().headers().range || null, videoBytes.length);
        if (range === "unsatisfiable") return route.fulfill({ status: 416 });
        const bytes = range ? videoBytes.subarray(range.start, range.end + 1) : videoBytes;
        return route.fulfill({ status: range ? 206 : 200, contentType: "video/mp4", body: bytes, headers: { "Accept-Ranges": "bytes", "Content-Length": String(bytes.length), ...(range ? { "Content-Range": `bytes ${range.start}-${range.end}/${videoBytes.length}` } : {}) } });
      });
      await context.route("**/api/outputs/fixture-output/lyrics**", (route: any) => route.fulfill({ contentType: "application/json", body: JSON.stringify({ lyrics: raw.lyrics }) }));
      const page = await context.newPage();
      await page.goto(`http://127.0.0.1:${PORT}/ml-parity.html#${encodeURIComponent(JSON.stringify({ templateId: layout.id, config: raw }))}`);
      await page.frameLocator('iframe[title="Preview layout musik"]').locator("#ml-logo img").first().waitFor({ state: "visible", timeout: 30000 });
      await page.waitForFunction(() => { const v = document.querySelector(".ml-clip video") as HTMLVideoElement; return v && v.readyState >= 2 && v.videoWidth > 0; }, undefined, { timeout: 20000 });
      await page.waitForFunction((family: string) => document.fonts.check(`700 40px '${family}'`, "世界") && [...document.fonts].some((face) => face.family.replace(/['"]/g, "") === family && face.status === "loaded"), String(config.lyricsFontFamily), { timeout: 30000 });
      await page.addStyleTag({ content: ".drag-layer, .sel-handle, .sel-box { display: none !important; }" });
      await page.mouse.move(0, 0);
      const report: Record<string, any> = { config: raw, times: {} };
      for (const time of times) {
        const frameIndex = Math.round(time * 30);
        await page.getByLabel("Posisi playback").fill(String(time));
        await page.waitForFunction((t: number) => { const v = document.querySelector(".ml-clip video") as HTMLVideoElement; return Math.abs(v.currentTime - t) < 0.01 && !v.seeking && v.readyState >= 2; }, time);
        await page.waitForTimeout(400);
        const previewPng = join(evidence, `${layout.kind}-${frameIndex}-preview.png`), framePng = join(evidence, `${layout.kind}-${frameIndex}-mp4.png`);
        await page.locator(".ml-stage").screenshot({ path: previewPng });
        await run(["ffmpeg", "-y", "-v", "error", "-i", mp4, "-vf", `select=eq(n\\,${frameIndex})`, "-frames:v", "1", framePng]);
        await run(["ffmpeg", "-y", "-v", "error", "-i", previewPng, "-i", framePng, "-filter_complex", "[0:v]scale=1080:1920:flags=lanczos[a];[a][1:v]hstack=inputs=2", join(evidence, `${layout.kind}-${frameIndex}-side-by-side.png`)]);
        const p = await rgb(previewPng), m = await rgb(framePng);
        const lyricsWindow: Box = layout.kind === "big-lyrics" ? { left: 10, top: 900, width: 1060, height: 700 }
          : layout.kind === "lyric-meaning" ? { left: 10, top: config.lyricsY - 20, width: 1060, height: 380 }
          : config.lyricsPosition === "top" ? { left: 10, top: config.lyricsMarginV - 20, width: 1060, height: config.lyricsFontSize * 2 + 40 }
          : { left: 10, top: 1920 - config.lyricsMarginV - config.lyricsFontSize * 2 - 20, width: 1060, height: config.lyricsFontSize * 2 + 40 };
        const media = layout.kind === "vinyl" ? vinylLabelBox(config) : musicLayoutMediaBox(config);
        const parts: Record<string, { win: Box; match: Rgb; tolerance: number }> = {
          // The browser composites the scaled <video> with soft edges: a few px of the frame edge are not full colour.
          clip: { win: grow(media, 12), match: clipInk, tolerance: 4 },
          // Text ink sung or not (placement), then the sung part alone (the karaoke sweep).
          lyrics: { win: lyricsWindow, match: layout.kind === "lyric-meaning" ? (r, g, b) => dark(r, g, b) || red(r, g, b) : (r, g, b) => white(r, g, b) || yellow(r, g, b), tolerance: 6 },
          sung: { win: lyricsWindow, match: layout.kind === "lyric-meaning" ? red : yellow, tolerance: 8 },
        };
        if (layout.kind === "now-playing") { const player = nowPlayingPlayer(config); parts.knob = { win: { left: player.track.left - 20, top: player.knobTop - 4, width: player.track.width + 40, height: 34 }, match: white, tolerance: 3 }; }
        if (layout.kind === "vinyl") parts.turned = { win: grow(media, 4), match: greenInk, tolerance: 4 };
        if (layout.kind === "lyric-meaning") parts.meaningBox = { win: lyricsWindow, match: yellow, tolerance: 4 };
        const result: Record<string, any> = {};
        for (const [name, { win, match, tolerance }] of Object.entries(parts)) {
          const a = ink(p, win, match), b = ink(m, win, match);
          result[name] = { preview: a, mp4: b, delta: a && b ? delta(a, b) : null, tolerance };
        }
        if (layout.kind === "anime-credit") {
          const credits = { left: config.creditX, top: config.creditTop, width: 560, height: 360 };
          result.creditsMean = { preview: mean(p, credits), mp4: mean(m, credits) };
        }
        report.times[time] = result;
      }
      await context.close();
      await writeFile(join(evidence, `${layout.kind}-parity.json`), JSON.stringify(report, null, 2));
      summary[layout.kind] = Object.fromEntries(Object.entries(report.times).map(([time, parts]: [string, any]) => [time, Object.fromEntries(Object.entries(parts).map(([name, r]: [string, any]) => [name, r.delta ?? (r.preview !== undefined && typeof r.preview === "number" ? `${r.preview.toFixed(1)} vs ${r.mp4.toFixed(1)}` : null)]))]));
      console.log(`${layout.kind}: ${JSON.stringify(summary[layout.kind])}`);
    }
    await writeFile(join(evidence, "summary.json"), JSON.stringify(summary, null, 2));
    console.log(`Music layout parity evidence: ${evidence}`);
    for (const [kind, times] of Object.entries(summary) as Array<[string, Record<string, Record<string, any>>]>) {
      const report = JSON.parse(await readFile(join(evidence, `${kind}-parity.json`), "utf8"));
      for (const [time, parts] of Object.entries(report.times) as Array<[string, Record<string, any>]>) {
        for (const [name, r] of Object.entries(parts)) {
          if (name === "creditsMean") { expect({ kind, time, name, close: Math.abs(r.preview - r.mp4) <= 6 }).toEqual({ kind, time, name, close: true }); continue; }
          expect({ kind, time, name, found: Boolean(r.preview && r.mp4) }).toEqual({ kind, time, name, found: true });
          expect({ kind, time, name, within: r.delta <= r.tolerance }).toEqual({ kind, time, name, within: true });
        }
      }
      void times;
    }
  } finally {
    await browser.close();
    server.kill();
    await Promise.all(files.map((file) => unlink(file).catch(() => {})));
  }
}, 600000);
