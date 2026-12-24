import { expect, test } from "bun:test";
import { parseByteRange } from "../apps/web/src/lib/http-range";
import { createRequire } from "node:module";
import { writeFile, unlink, mkdir, mkdtemp, readFile } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join, resolve } from "node:path";
import { classicWhiteFilter, generateNewsOverlayHtml, newsOverlayOptions, resolveNewsRender } from "../apps/video-renderer/src/news-overlay";
import { classicWhiteMediaBox } from "../packages/template-engine/src";
import { RENDER_ASSET_ORIGIN, routeRenderAssets } from "../apps/image-renderer/src/asset-route";
import { MOKULTUR, mokulturFileAssets } from "./helpers/mokultur-brand";
import { viteAliases } from "./helpers/vite-aliases";
const { chromium } = createRequire(new URL("../apps/web/package.json", import.meta.url))("playwright");

/**
 * Render parity for a moved and resized Classic White reel: the editor preview (CanvaEditor in
 * Vite) against the real render path (overlay HTML captured in Chromium, then the ffmpeg graph).
 * Compares element boxes measured in both DOMs, and the ink of each element in a preview
 * screenshot against the same element in a frame of the MP4. CLASSIC_WHITE_EVIDENCE keeps the
 * frame, the preview, a side-by-side image and the measurements. Both sides draw Mokultur's brand
 * (the editor gets it through the workspace-brand context, as the root layout provides it).
 */
const PORT = 3019;
type Box = { left: number; top: number; width: number; height: number };
type Part = "logo" | "media" | "badge" | "headline" | "source" | "footer";
const PARTS: Part[] = ["logo", "media", "badge", "headline", "source", "footer"];

// Logo up-left and bigger, video lower and right, headline above the video and bigger,
// badges pushed right, source lower and bigger, footer higher.
const CONFIG = {
  layoutStyle: "classic-white", headline: "Momen puncak **Ichigo & Aizen** di TYBW", category: "Know Your Culture, Anime",
  source: "© Tite Kubo / Shueisha / Pierrot", categoryBg: "#F1FF32", categoryColor: "#000000", headlineColor: "#000000",
  headlineLineHeight: 1.14, headlineLetterSpacing: -3, logoType: "dual", logoPosition: "center", footerType: "official-socials",
  showSubtitle: false, watermarkScale: 1, badgeScale: 1, mediaAssetId: "fixture",
  mediaScale: 1, mediaOffsetX: 20, mediaOffsetY: 300,
  logoScale: 1.3, logoOffsetX: -280, logoOffsetY: 40,
  headlineSize: 76, headlineOffsetX: -30, headlineOffsetY: -1000,
  badgeOffsetX: 120, badgeOffsetY: 0,
  sourceScale: 1.6, sourceOffsetX: 0, sourceOffsetY: 100,
  footerOffsetX: 0, footerOffsetY: -80,
};

// An untouched output with the template defaults (no offsets): the preview must match too.
const DEFAULT_CONFIG = {
  layoutStyle: "classic-white", headline: "Momen puncak **Ichigo & Aizen** di TYBW", category: "Know Your Culture, Anime",
  source: "© Tite Kubo / Shueisha / Pierrot", categoryBg: "#F1FF32", categoryColor: "#000000", headlineColor: "#000000", headlineSize: 64,
  headlineLineHeight: 1.14, headlineLetterSpacing: -3, logoType: "dual", logoPosition: "center", logoScale: 0.8, footerType: "official-socials",
  showSubtitle: false, watermarkScale: 1, badgeScale: 1, mediaScale: 1.5, mediaOffsetY: 0, mediaAssetId: "fixture",
};
// Search margin around each rendered element: wide for the spread-out moved layout, tight for the default stack.
// The 4:5 frame (Rasio video): the render must be that size, match the preview and cut nothing off.
const CASES: Array<{ name: string; config: Record<string, any>; margin: number; height?: number }> = [
  { name: "moved", config: CONFIG, margin: 30 }, { name: "default", config: DEFAULT_CONFIG, margin: 8 },
  { name: "feed-4x5", config: { ...DEFAULT_CONFIG, aspectRatio: "4:5", width: 1080, height: 1920 }, margin: 8, height: 1350 },
  // Three title lines still end above the footer in the shorter frame.
  { name: "feed-4x5-long", config: { ...DEFAULT_CONFIG, aspectRatio: "4:5", headline: "Momen puncak **Ichigo & Aizen** di TYBW yang ditunggu penggemar sejak manga tamat bertahun-tahun lalu" }, margin: 8, height: 1350 },
];

const run = async (args: string[]) => {
  const child = Bun.spawn(args, { stdout: "pipe", stderr: "pipe" });
  const [out, err, code] = await Promise.all([new Response(child.stdout).arrayBuffer(), new Response(child.stderr).text(), child.exited]);
  if (code) throw new Error(`${args[0]} failed: ${err}`);
  return Buffer.from(out);
};
/** Any image as raw RGB at 1080 × the frame's height. */
const rgb = (file: string, height = 1920) => run(["ffmpeg", "-v", "error", "-i", file, "-vf", `scale=1080:${height}:flags=lanczos`, "-frames:v", "1", "-pix_fmt", "rgb24", "-f", "rawvideo", "pipe:1"]);
/** Bounding box of the pixels matching `match` inside `win`. */
function ink(pixels: Buffer, win: Box, match: (r: number, g: number, b: number) => boolean, frameHeight = 1920): Box | null {
  let x0 = Infinity, y0 = Infinity, x1 = -Infinity, y1 = -Infinity;
  for (let y = Math.max(0, Math.floor(win.top)); y < Math.min(frameHeight, Math.ceil(win.top + win.height)); y++) {
    for (let x = Math.max(0, Math.floor(win.left)); x < Math.min(1080, Math.ceil(win.left + win.width)); x++) {
      const i = (y * 1080 + x) * 3;
      if (match(pixels[i], pixels[i + 1], pixels[i + 2])) { x0 = Math.min(x0, x); y0 = Math.min(y0, y); x1 = Math.max(x1, x); y1 = Math.max(y1, y); }
    }
  }
  return x1 < 0 ? null : { left: x0, top: y0, width: x1 - x0 + 1, height: y1 - y0 + 1 };
}
const grow = (b: Box, m: number): Box => ({ left: b.left - m, top: b.top - m, width: b.width + 2 * m, height: b.height + 2 * m });
const delta = (a: Box, b: Box) => Math.max(Math.abs(a.left - b.left), Math.abs(a.top - b.top), Math.abs(a.left + a.width - b.left - b.width), Math.abs(a.top + a.height - b.top - b.height));
const MATCH: Record<Part, (r: number, g: number, b: number) => boolean> = {
  media: (r, g, b) => r > 120 && g < 90 && b > 120,
  logo: (r, g, b) => Math.min(r, g, b) < 200,
  badge: (r, g, b) => r > 200 && g > 215 && b < 120,
  headline: (r, g, b) => Math.max(r, g, b) < 90,
  source: (r, g, b) => Math.max(r, g, b) < 90,
  footer: (r, g, b) => Math.min(r, g, b) < 200,
};

// Same DOM measurements in both documents, in export pixels.
const MEASURE = `(() => {
  const union = (rects) => { rects = rects.filter(r => r.width > 0 && r.height > 0); if (!rects.length) return null; const l = Math.min(...rects.map(r => r.left)), t = Math.min(...rects.map(r => r.top)); return { left: l, top: t, right: Math.max(...rects.map(r => r.right)), bottom: Math.max(...rects.map(r => r.bottom)) }; };
  const text = (el) => { const range = document.createRange(); range.selectNodeContents(el); return range.getBoundingClientRect(); };
  const stage = document.querySelector('[data-cw-stage]');
  let parts;
  if (stage) {
    const q = (p) => document.querySelector('[data-cw-part="' + p + '"]');
    parts = { logo: union([...q('logo').querySelectorAll('img')].map(e => e.getBoundingClientRect())), media: document.querySelector('[data-classic-media]').getBoundingClientRect(),
      badge: union([...q('badge').children].map(e => e.getBoundingClientRect())), headline: text(q('headline')), source: text(q('source')),
      footer: union([...q('footer').querySelectorAll('img, span')].map(e => e.getBoundingClientRect())) };
  } else {
    const h1 = document.querySelector('h1'), column = h1.parentElement, divs = [...document.body.children].filter(e => e.tagName === 'DIV');
    parts = { logo: union([...divs[0].querySelectorAll('img')].map(e => e.getBoundingClientRect())), media: document.querySelector('svg').getBoundingClientRect(),
      badge: union([...column.firstElementChild.children].map(e => e.getBoundingClientRect())), headline: text(h1), source: text(column.lastElementChild),
      footer: union([...divs[divs.length - 1].querySelectorAll('img')].map(e => e.getBoundingClientRect())) };
  }
  const origin = stage ? stage.getBoundingClientRect() : { left: 0, top: 0, width: 1080 };
  const k = 1080 / origin.width;
  return Object.fromEntries(Object.entries(parts).map(([p, r]) => [p, { left: (r.left - origin.left) * k, top: (r.top - origin.top) * k, width: (r.right - r.left) * k, height: (r.bottom - r.top) * k }]));
})()`;

test("Classic White: moved + resized (and untouched) elements land in the same place in the preview and the MP4", async () => {
  const evidence = process.env.CLASSIC_WHITE_EVIDENCE || await mkdtemp(join(tmpdir(), "classic-white-parity-"));
  await mkdir(evidence, { recursive: true });
  const work = await mkdtemp(join(tmpdir(), "classic-white-parity-work-"));
  const root = resolve("apps/web");
  const video = join(work, "magenta.mp4"), overlay = join(work, "overlay.png"), mp4 = join(work, "classic-white.mp4");
  // A flat magenta clip makes the video frame easy to find in both images.
  await run(["ffmpeg", "-y", "-v", "error", "-f", "lavfi", "-i", "color=c=0xFF00FF:s=640x360:r=30:d=2", "-f", "lavfi", "-i", "sine=frequency=440:duration=2", "-c:v", "libx264", "-preset", "ultrafast", "-pix_fmt", "yuv420p", "-c:a", "aac", "-shortest", video]);

  const files = ["parity-validation.html", "parity-validation.ts", "parity-validation.vite.ts"].map(name => resolve(root, name));
  await writeFile(files[2], `import { defineConfig } from "vite"; import { svelte } from "@sveltejs/vite-plugin-svelte"; import tailwindcss from "@tailwindcss/vite"; export default defineConfig({publicDir:"static",plugins:[tailwindcss(),svelte({configFile:false})],resolve:{alias:${JSON.stringify(viteAliases(root))}},server:{host:"127.0.0.1",port:${PORT},strictPort:true}});`);
  // Same web fonts as the real editor page (app.html links the self-hosted Inter; Vite serves static/).
  const appFonts = ((await readFile(resolve(root, "src/app.html"), "utf8")).match(/<link href="\/fonts\/google\/[^"]+\.css" rel="stylesheet">/) ?? [""])[0];
  await writeFile(files[0], `<html><head><meta name="viewport" content="width=device-width,initial-scale=1">${appFonts}</head><body><div id="app"></div><script type="module" src="/parity-validation.ts"></script></body></html>`);
  await writeFile(files[1], `
    import { mount } from 'svelte';
    import { writable } from 'svelte/store';
    import CanvaEditor from './src/lib/components/CanvaEditor.svelte';
    import './src/app.css';
    mount(CanvaEditor, { target: document.getElementById('app')!, props: {
      content: { id: 'fixture', title: 'Bleach TYBW' },
      output: { id: 'fixture-output', type: 'video', templateId: 'tmpl_classic_white_reels', config: JSON.parse(decodeURIComponent(location.hash.slice(1))) },
      assets: [{ id: 'fixture', storageKey: 'parity-fixture.mp4', type: 'video', width: 640, height: 360, duration: 2 }], captions: [],
      templates: [{ id: 'tmpl_classic_white_reels', defaultConfig: {} }], onSave: async () => {}, onRender: async () => {},
    }, context: new Map([[Symbol.for('ngomten.workspace-brand'), writable(${JSON.stringify(MOKULTUR)})]]) });
  `);
  const server = Bun.spawn([process.execPath, "x", "vite", "--config", "parity-validation.vite.ts", "--port", String(PORT)], { cwd: root, stdout: "ignore", stderr: "ignore" });
  const browser = await chromium.launch({ headless: true, ...(process.env.CHROME_PATH ? { executablePath: process.env.CHROME_PATH } : {}), args: ["--no-sandbox"] });
  try {
    for (let attempt = 0; attempt < 60; attempt++) {
      try { if ((await fetch(`http://127.0.0.1:${PORT}/parity-validation.html`)).ok) break; } catch {}
      await Bun.sleep(500);
    }
    const videoBytes = await readFile(video);
    for (const { name, config, margin, height = 1920 } of CASES) {
      // 1. Render path: the overlay HTML renderVideo() builds, captured the way it captures it, then ffmpeg.
      const render = resolveNewsRender(config, "Parity", "tmpl_classic_white_reels", MOKULTUR);
      // The frame the editor shows is the frame that is rendered (a stored 1080 × 1920 does not win over the chosen ratio).
      expect([render.width, render.height]).toEqual([1080, height]);
      const renderContext = await browser.newContext({ viewport: { width: 1080, height }, deviceScaleFactor: 1 });
      const renderPage = await renderContext.newPage();
      await routeRenderAssets(renderPage, { exists: async () => false } as any);
      await renderPage.setContent(generateNewsOverlayHtml({ ...newsOverlayOptions(render, "", "", await mokulturFileAssets()), fontOrigin: RENDER_ASSET_ORIGIN }), { waitUntil: "networkidle" });
      await renderPage.evaluate(async () => { await document.fonts.ready; await Promise.all(Array.from(document.images).map(img => img.decode())); });
      const renderBoxes: Record<Part, Box> = await renderPage.evaluate(MEASURE);
      await renderPage.screenshot({ path: overlay, omitBackground: true });
      await renderContext.close();
      await run(["ffmpeg", "-y", "-v", "error", "-i", video, "-i", overlay, "-filter_complex", classicWhiteFilter(render), "-map", "[out]", "-map", "0:a?",
        "-c:v", "libx264", "-preset", "veryfast", "-crf", "16", "-pix_fmt", "yuv420p", "-c:a", "aac", "-shortest", mp4]);
      const framePng = join(evidence, `${name}-render-frame.png`);
      await run(["ffmpeg", "-y", "-v", "error", "-i", mp4, "-vf", "select=eq(n\\,15)", "-frames:v", "1", framePng]);

      // 2. Editor preview with the same saved config (high pixel density for a sharp screenshot).
      // Tall enough for the whole preview: with its top cut off, every measure below shifts.
      const context = await browser.newContext({ viewport: { width: 1440, height: 1400 }, deviceScaleFactor: 3 });
      await context.route("**/api/storage/parity-fixture.mp4", (route: any) => {
        const range = parseByteRange(route.request().headers().range || null, videoBytes.length);
        if (range === "unsatisfiable") return route.fulfill({ status: 416 });
        const bytes = range ? videoBytes.subarray(range.start, range.end + 1) : videoBytes;
        return route.fulfill({ status: range ? 206 : 200, contentType: "video/mp4", body: bytes, headers: { "Accept-Ranges": "bytes", "Content-Length": String(bytes.length), ...(range ? { "Content-Range": `bytes ${range.start}-${range.end}/${videoBytes.length}` } : {}) } });
      });
      const page = await context.newPage();
      await page.goto(`http://127.0.0.1:${PORT}/parity-validation.html#${encodeURIComponent(JSON.stringify(config))}`);
      await page.getByRole("button", { name: /^Geser judul/ }).waitFor({ timeout: 15000 });
      await page.waitForFunction(() => { const v = document.querySelector("[data-classic-media] video") as HTMLVideoElement; return v && v.readyState >= 2; });
      await page.evaluate(async () => { await document.fonts.ready; await Promise.all(Array.from(document.images).map(img => img.decode())); });
      const previewBoxes: Record<Part, Box> = await page.evaluate(MEASURE);
      // Screenshot of the 1080 × 1920 stage (export coordinates), without the edit handles or the play button.
      const stageRect = (await page.locator("[data-cw-stage]").boundingBox())!;
      await page.addStyleTag({ content: "[data-cw-stage], [data-cw-play] { display: none !important; }" });
      await page.mouse.move(0, 0);
      const previewPng = join(evidence, `${name}-preview.png`);
      await page.screenshot({ path: previewPng, clip: stageRect });
      await page.screenshot({ path: join(evidence, `${name}-editor.png`) });
      await context.close();
      await run(["ffmpeg", "-y", "-v", "error", "-i", previewPng, "-i", framePng, "-filter_complex", `[0:v]scale=1080:${height}:flags=lanczos[a];[a][1:v]hstack=inputs=2`, join(evidence, `${name}-side-by-side.png`)]);

      // 3. Compare boxes measured in both DOMs, and the ink of each element in the preview
      // screenshot and the MP4 frame (searched around the rendered element).
      const previewPixels = await rgb(previewPng, height), framePixels = await rgb(framePng, height);
      const report: Record<string, unknown> = {};
      for (const part of PARTS) {
        const window = grow(renderBoxes[part], margin);
        const inkPreview = ink(previewPixels, window, MATCH[part], height), inkRender = ink(framePixels, window, MATCH[part], height);
        report[part] = { renderDom: renderBoxes[part], previewDom: previewBoxes[part], domDelta: delta(renderBoxes[part], previewBoxes[part]), inkRender, inkPreview, inkDelta: inkRender && inkPreview ? delta(inkRender, inkPreview) : null };
      }
      report.mediaGeometry = classicWhiteMediaBox(config);
      await writeFile(join(evidence, `${name}-parity.json`), JSON.stringify(report, null, 2));
      console.log(`Classic White parity (${name}) evidence: ${evidence}`);
      for (const part of PARTS) {
        const r = report[part] as any;
        console.log(`  ${part.padEnd(9)} dom Δ ${r.domDelta.toFixed(1).padStart(5)} px   ink Δ ${r.inkDelta === null ? "  n/a" : String(r.inkDelta).padStart(5)} px`);
      }
      for (const part of PARTS) {
        const r = report[part] as any;
        expect(r.inkRender).not.toBeNull();
        expect(r.inkPreview).not.toBeNull();
        // Nothing hangs out of the frame.
        expect(r.renderDom.top).toBeGreaterThanOrEqual(0);
        expect(r.renderDom.top + r.renderDom.height).toBeLessThanOrEqual(height);
        expect(r.domDelta).toBeLessThanOrEqual(part === "media" ? 0.5 : 4);
        // Badge text at 1/3 size rasterises ~2% narrower in the editor (row stays centred): 6 px there.
        expect(r.inkDelta).toBeLessThanOrEqual(part === "badge" ? 6 : 4);
      }
      // The video sits where the geometry says in the MP4 too (ffmpeg uses even x/y on yuv420).
      const frameInk = (report.media as any).inkRender as Box, geometry = classicWhiteMediaBox(config);
      expect(Math.abs(frameInk.top - geometry.top)).toBeLessThanOrEqual(2);
      expect(Math.abs(frameInk.left - geometry.left)).toBeLessThanOrEqual(2);
      expect(Math.abs(frameInk.width - geometry.width)).toBeLessThanOrEqual(3);
      expect(Math.abs(frameInk.height - geometry.height)).toBeLessThanOrEqual(3);
    }
  } finally {
    await browser.close();
    server.kill();
    await Promise.all(files.map(file => unlink(file).catch(() => {})));
  }
}, 180000);
