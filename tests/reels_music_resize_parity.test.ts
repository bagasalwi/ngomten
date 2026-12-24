import { expect, test } from "bun:test";
import { parseByteRange } from "../apps/web/src/lib/http-range";
import { createRequire } from "node:module";
import { writeFile, unlink, mkdir, mkdtemp, readFile } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join, resolve } from "node:path";
import { captureReelsCard, reelsCardFfmpegArgs } from "../apps/video-renderer/src/reels-card";
import { captureMusicLyrics, prepareMusicLyricsRender } from "../apps/video-renderer/src/music-lyrics";
import { renderMusicLyricsHtml, renderReelsCardHtml, resolveMusicLyrics, resolveReelsCard } from "../packages/template-engine/src";
import { cardReelsMediaBox, onCanvas } from "../apps/web/src/lib/card-reels-edit";
import { MOKULTUR, mokulturFileAssets } from "./helpers/mokultur-brand";
import { viteAliases } from "./helpers/vite-aliases";
const { chromium } = createRequire(new URL("../apps/web/package.json", import.meta.url))("playwright");

/**
 * Render parity for resized Reels Card and Music outputs: the editor preview (CanvaEditor in Vite)
 * against the real render path (overlay captured in Chromium with the renderer's own capture
 * functions, then its ffmpeg graph; Music lyrics burned in by libass, which the preview draws at
 * ASS_INTER_EM of the ASS size). Compares the card and logo
 * boxes measured in both DOMs, and the ink of card, logo, video and lyrics in a preview screenshot
 * against a frame of the MP4. RESIZE_PARITY_EVIDENCE keeps frames, previews, side-by-sides and the
 * numbers.
 */
const PORT = 3143;
type Box = { left: number; top: number; width: number; height: number };
type Part = "card" | "logo" | "media" | "lyrics";
const LINES = [{ start: 0, end: 2, text: "Sayonara dake datta" }];
const REELS_TEXT = { headline: "Colorcode comeback di\nConstant Change tour! **Merra tetap menjadi pilihan**", category: "Know Your Culture, Music", source: "© COLORCODE", mediaAssetId: "fixture" };
const MUSIC_TEXT = { songTitle: "Sparkle", songArtist: "RADWIMPS", songAlbum: "Your Name", creditLine: "© RADWIMPS · Lirik: LRCLIB", mediaAssetId: "fixture", lyricsKaraoke: false, lyricsShowRomanized: false, lyricsShowTranslation: false, lyrics: { status: "ready", requestId: "r0", lines: LINES } };
const CASES: Array<{ name: string; kind: "reels" | "music"; config: Record<string, any>; parts: Part[] }> = [
  // Resized with the new handles: card narrower and off-centre, logo wider, a 16:9 clip in cover at 60 % (wider than the canvas, not cropped to its box), moved.
  { name: "reels-resized", kind: "reels", config: { ...REELS_TEXT, layoutStyle: "reels-card", cardWidth: 760, cardX: -80, logoWidth: 330, mediaFit: "cover", mediaScale: 0.6, mediaOffsetX: 40, mediaOffsetY: 120 }, parts: ["card", "logo", "media"] },
  { name: "reels-default", kind: "reels", config: { ...REELS_TEXT, layoutStyle: "reels-card" }, parts: ["card", "logo", "media"] },
  // Music: lyric text 96 px, card narrower, logo wider, the clip contained at 130 % and moved.
  { name: "music-resized", kind: "music", config: { ...MUSIC_TEXT, layoutStyle: "song-lyrics", lyricsFontSize: 96, cardWidth: 820, cardX: 60, logoWidth: 300, mediaFit: "contain", mediaScale: 1.3, mediaOffsetX: -30, mediaOffsetY: -300 }, parts: ["card", "logo", "media", "lyrics"] },
  { name: "music-default", kind: "music", config: { ...MUSIC_TEXT, layoutStyle: "song-lyrics", mediaFit: "contain" }, parts: ["card", "logo", "media", "lyrics"] },
];

const run = async (args: string[]) => {
  const child = Bun.spawn(args, { stdout: "pipe", stderr: "pipe" });
  const [out, err, code] = await Promise.all([new Response(child.stdout).arrayBuffer(), new Response(child.stderr).text(), child.exited]);
  if (code) throw new Error(`${args[0]} failed: ${err}`);
  return Buffer.from(out);
};
const rgb = (file: string) => run(["ffmpeg", "-v", "error", "-i", file, "-vf", "scale=1080:1920:flags=lanczos", "-frames:v", "1", "-pix_fmt", "rgb24", "-f", "rawvideo", "pipe:1"]);
function ink(pixels: Buffer, win: Box, match: (r: number, g: number, b: number) => boolean): Box | null {
  let x0 = Infinity, y0 = Infinity, x1 = -Infinity, y1 = -Infinity;
  for (let y = Math.max(0, Math.floor(win.top)); y < Math.min(1920, Math.ceil(win.top + win.height)); y++) {
    for (let x = Math.max(0, Math.floor(win.left)); x < Math.min(1080, Math.ceil(win.left + win.width)); x++) {
      const i = (y * 1080 + x) * 3;
      if (match(pixels[i], pixels[i + 1], pixels[i + 2])) { x0 = Math.min(x0, x); y0 = Math.min(y0, y); x1 = Math.max(x1, x); y1 = Math.max(y1, y); }
    }
  }
  return x1 < 0 ? null : { left: x0, top: y0, width: x1 - x0 + 1, height: y1 - y0 + 1 };
}
const grow = (b: Box, m: number): Box => ({ left: b.left - m, top: b.top - m, width: b.width + 2 * m, height: b.height + 2 * m });
const delta = (a: Box, b: Box) => Math.max(Math.abs(a.left - b.left), Math.abs(a.top - b.top), Math.abs(a.left + a.width - b.left - b.width), Math.abs(a.top + a.height - b.top - b.height));
const magenta = (r: number, g: number, b: number) => r > 150 && g < 100 && b > 150;
const MATCH: Record<Part, (r: number, g: number, b: number) => boolean> = {
  media: magenta,
  card: (r, g, b) => Math.min(r, g, b) > 235,
  // Logo artwork: anything that is neither the clip (magenta) nor the black backdrop.
  logo: (r, g, b) => !magenta(r, g, b) && Math.max(r, g, b) > 70,
  lyrics: (r, g, b) => Math.min(r, g, b) > 200,
};
/** DOM boxes of the card and logo in a document drawn at export size (preview iframe or capture page). */
const MEASURE = (prefix: string) => `(() => { const box = (id) => { const el = document.getElementById(id); if (!el) return null; const r = el.getBoundingClientRect(); return { left: r.left, top: r.top, width: r.width, height: r.height }; };
  return { card: box('${prefix}-card'), logo: box('${prefix}-logo') }; })()`;

test("Reels Card and Music: resized (and default) elements land in the same place in the preview and the MP4", async () => {
  const evidence = process.env.RESIZE_PARITY_EVIDENCE || await mkdtemp(join(tmpdir(), "resize-parity-"));
  await mkdir(evidence, { recursive: true });
  const work = await mkdtemp(join(tmpdir(), "resize-parity-work-"));
  const root = resolve("apps/web");
  // A flat magenta 16:9 clip: the video box is easy to find in both images.
  const video = join(work, "magenta.mp4");
  await run(["ffmpeg", "-y", "-v", "error", "-f", "lavfi", "-i", "color=c=0xFF00FF:s=1280x720:r=30:d=2", "-f", "lavfi", "-i", "sine=frequency=440:duration=2", "-c:v", "libx264", "-preset", "ultrafast", "-pix_fmt", "yuv420p", "-c:a", "aac", "-shortest", video]);
  const files = ["resize-parity.html", "resize-parity.ts", "resize-parity.vite.ts"].map(name => resolve(root, name));
  await writeFile(files[2], `import { defineConfig } from "vite"; import { svelte } from "@sveltejs/vite-plugin-svelte"; import tailwindcss from "@tailwindcss/vite"; export default defineConfig({publicDir:"static",plugins:[tailwindcss(),svelte({configFile:false})],resolve:{alias:${JSON.stringify(viteAliases(root))}},server:{host:"127.0.0.1",port:${PORT},strictPort:true}});`);
  const appFonts = ((await readFile(resolve(root, "src/app.html"), "utf8")).match(/<link href="\/fonts\/google\/[^"]+\.css" rel="stylesheet">/) ?? [""])[0];
  await writeFile(files[0], `<html><head><meta name="viewport" content="width=device-width,initial-scale=1">${appFonts}</head><body><div id="app"></div><script type="module" src="/resize-parity.ts"></script></body></html>`);
  await writeFile(files[1], `
    import { mount } from 'svelte';
    import { writable } from 'svelte/store';
    import CanvaEditor from './src/lib/components/CanvaEditor.svelte';
    import './src/app.css';
    const config = JSON.parse(decodeURIComponent(location.hash.slice(1)));
    const templateId = config.layoutStyle === 'song-lyrics' ? 'tmpl_song_lyrics' : 'tmpl_reels_card';
    mount(CanvaEditor, { target: document.getElementById('app')!, props: {
      content: { id: 'fixture', title: 'Parity' }, output: { id: 'fixture-output', type: 'video', templateId, config },
      assets: [{ id: 'fixture', storageKey: 'parity-fixture.mp4', type: 'video', width: 1280, height: 720, duration: 2 }], captions: [],
      templates: [{ id: templateId, defaultConfig: {} }], onSave: async () => {}, onRender: async () => {},
    }, context: new Map([[Symbol.for('ngomten.workspace-brand'), writable(${JSON.stringify(MOKULTUR)})]]) });
  `);
  const server = Bun.spawn([process.execPath, "x", "vite", "--config", "resize-parity.vite.ts", "--port", String(PORT)], { cwd: root, stdout: "ignore", stderr: "ignore" });
  const browser = await chromium.launch({ headless: true, ...(process.env.CHROME_PATH ? { executablePath: process.env.CHROME_PATH } : {}), args: ["--no-sandbox"] });
  const brand = await mokulturFileAssets();
  const summary: Record<string, unknown> = {};
  try {
    for (let attempt = 0; attempt < 60; attempt++) {
      try { if ((await fetch(`http://127.0.0.1:${PORT}/resize-parity.html`)).ok) break; } catch {}
      await Bun.sleep(500);
    }
    const videoBytes = await readFile(video);
    for (const { name, kind, config: raw, parts } of CASES) {
      const config = kind === "reels" ? resolveReelsCard(raw, MOKULTUR) : resolveMusicLyrics(raw, MOKULTUR);
      const prefix = kind === "reels" ? "reels" : "music";
      // 1. Render path: the renderer's capture + ffmpeg graph; DOM boxes from the same HTML at export size.
      const mp4 = join(work, `${name}.mp4`);
      const measurePage = await browser.newPage({ viewport: { width: 1080, height: 1920 }, deviceScaleFactor: 1 });
      await measurePage.setContent(kind === "reels" ? renderReelsCardHtml(config, "all", brand) : renderMusicLyricsHtml(config, brand));
      await measurePage.evaluate(async () => { await document.fonts.load("400 64px Inter"); await document.fonts.load("700 64px Inter"); await document.fonts.ready; await Promise.all(Array.from(document.images).map(img => img.decode())); });
      const renderBoxes: Record<string, Box> = await measurePage.evaluate(MEASURE(prefix));
      await measurePage.close();
      if (kind === "reels") {
        const logo = join(work, `${name}-logo.png`), card = join(work, `${name}-card.png`);
        await captureReelsCard(browser, config, {} as any, logo, card, brand);
        await run(["ffmpeg", "-filter_complex_threads", "2", ...reelsCardFfmpegArgs(video, true, logo, card, mp4, config, 2, 16, "veryfast")]);
      } else {
        const overlay = join(work, `${name}-overlay.png`);
        await captureMusicLyrics(browser, config, overlay, brand);
        await run(["ffmpeg", "-filter_complex_threads", "2", ...await prepareMusicLyricsRender({ input: video, isVideo: true, overlay, output: mp4, tmpDir: work, config, duration: 2, crf: 16, preset: "veryfast" })]);
      }
      const framePng = join(evidence, `${name}-render-frame.png`);
      await run(["ffmpeg", "-y", "-v", "error", "-i", mp4, "-vf", "select=eq(n\\,15)", "-frames:v", "1", framePng]);

      // 2. Editor preview with the same saved config, sharp (3× density).
      // Tall enough for the whole preview: with its top cut off, every measure below shifts.
      const context = await browser.newContext({ viewport: { width: 1440, height: 1400 }, deviceScaleFactor: 3 });
      await context.route("**/api/storage/parity-fixture.mp4", (route: any) => {
        const range = parseByteRange(route.request().headers().range || null, videoBytes.length);
        if (range === "unsatisfiable") return route.fulfill({ status: 416 });
        const bytes = range ? videoBytes.subarray(range.start, range.end + 1) : videoBytes;
        return route.fulfill({ status: range ? 206 : 200, contentType: "video/mp4", body: bytes, headers: { "Accept-Ranges": "bytes", "Content-Length": String(bytes.length), ...(range ? { "Content-Range": `bytes ${range.start}-${range.end}/${videoBytes.length}` } : {}) } });
      });
      const page = await context.newPage();
      await page.goto(`http://127.0.0.1:${PORT}/resize-parity.html#${encodeURIComponent(JSON.stringify(raw))}`);
      const title = kind === "reels" ? "Preview Reels Card" : "Preview Music";
      const frame = page.frameLocator(`iframe[title="${title}"]`);
      await frame.locator(`#${prefix}-card`).waitFor({ state: "visible", timeout: 20000 });
      await page.waitForFunction(() => { const v = document.querySelector("video:not([aria-hidden])") as HTMLVideoElement; return v && v.readyState >= 2 && v.videoWidth > 0; });
      await page.waitForFunction((t: string) => (document.querySelector(`iframe[title="${t}"]`) as HTMLIFrameElement)?.contentDocument?.fonts.check("400 64px Inter"), title);
      await page.waitForTimeout(300);
      const previewBoxes: Record<string, Box> = await page.frameLocator(`iframe[title="${title}"]`).locator("body").evaluate((_: Element, src: string) => (0, eval)(src), MEASURE(prefix));
      const mediaEl = await page.locator(`video:not([aria-hidden])`).evaluate((el: HTMLElement) => ({ left: parseFloat(el.style.left), top: parseFloat(el.style.top), width: parseFloat(el.style.width), height: parseFloat(el.style.height) }));
      const stage = (await page.locator(`iframe[title="${title}"]`).boundingBox())!;
      // Only the composition: no edit handles, grips or playback overlay.
      await page.addStyleTag({ content: ".drag-layer, .drag-media, .sel-handle, .sel-box, .center-guide { display: none !important; }" });
      await page.mouse.move(0, 0);
      const previewPng = join(evidence, `${name}-preview.png`);
      await page.screenshot({ path: previewPng, clip: stage });
      await context.close();
      await run(["ffmpeg", "-y", "-v", "error", "-i", previewPng, "-i", framePng, "-filter_complex", "[0:v]scale=1080:1920:flags=lanczos[a];[a][1:v]hstack=inputs=2", join(evidence, `${name}-side-by-side.png`)]);

      // 3. Compare.
      const previewPixels = await rgb(previewPng), framePixels = await rgb(framePng);
      // ffmpeg's video box (the preview draws its <video> there), limited to the searched area.
      const full = onCanvas(cardReelsMediaBox(config, 16 / 9))!;
      const geometry: Box = { left: Math.max(10, full.left), top: Math.max(10, full.top), width: Math.min(1070, full.left + full.width) - Math.max(10, full.left), height: Math.min(1910, full.top + full.height) - Math.max(10, full.top) };
      const lyricsWindow: Box = { left: 10, top: 1920 - config.lyricsMarginV - config.lyricsFontSize * 3, width: 1060, height: config.lyricsFontSize * 3 + 40 };
      // The video is searched 10 px inside the canvas edge: the preview shell's rounded corners and
      // border cover the outermost pixels of the screenshot.
      const inset: Box = { left: 10, top: 10, width: 1060, height: 1900 };
      const windows: Record<Part, Box> = { card: grow(renderBoxes.card, 24), logo: grow(renderBoxes.logo, 24), media: inset, lyrics: lyricsWindow };
      const report: Record<string, any> = { config: raw, mediaGeometry: geometry, previewMediaElement: mediaEl };
      for (const part of parts) {
        const inkRender = ink(framePixels, windows[part], MATCH[part]), inkPreview = ink(previewPixels, windows[part], MATCH[part]);
        report[part] = {
          renderDom: renderBoxes[part] ?? null, previewDom: previewBoxes[part] ?? null,
          domDelta: renderBoxes[part] && previewBoxes[part] ? delta(renderBoxes[part], previewBoxes[part]) : null,
          inkRender, inkPreview, inkDelta: inkRender && inkPreview ? delta(inkRender, inkPreview) : null,
        };
      }
      await writeFile(join(evidence, `${name}-parity.json`), JSON.stringify(report, null, 2));
      summary[name] = Object.fromEntries(parts.map(p => [p, { domDelta: report[p].domDelta, inkDelta: report[p].inkDelta }]));
      console.log(`${name}:`);
      for (const part of parts) console.log(`  ${part.padEnd(7)} dom Δ ${report[part].domDelta === null ? "  n/a" : report[part].domDelta.toFixed(1).padStart(5)} px   ink Δ ${report[part].inkDelta === null ? "  n/a" : String(report[part].inkDelta).padStart(5)} px`);

      for (const part of parts) {
        expect(report[part].inkRender).not.toBeNull();
        expect(report[part].inkPreview).not.toBeNull();
        if (part === "card" || part === "logo") expect(report[part].domDelta).toBeLessThanOrEqual(0.5);
        // Lyrics: libass in the MP4, CSS at ASS_INTER_EM in the preview; anti-aliasing of the outline differs a little.
        expect(report[part].inkDelta).toBeLessThanOrEqual(part === "lyrics" ? 6 : 4);
      }
      // The preview video element is ffmpeg's box, and the MP4 shows the clip there (±2 px, yuv420 rounding).
      const frameInk = report.media.inkRender as Box;
      expect(delta(frameInk, geometry)).toBeLessThanOrEqual(2);
      expect(delta(mediaEl, cardReelsMediaBox(config, 16 / 9))).toBeLessThanOrEqual(0.01);
    }
    await writeFile(join(evidence, "summary.json"), JSON.stringify(summary, null, 2));
    console.log(`Resize parity evidence: ${evidence}`);
  } finally {
    await browser.close();
    server.kill();
    await Promise.all(files.map(file => unlink(file).catch(() => {})));
  }
}, 300000);
