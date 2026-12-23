import { expect, test } from "bun:test";
import { createRequire } from "node:module";
import { writeFile, unlink, mkdir, mkdtemp, readFile } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join, resolve } from "node:path";
import { parseByteRange } from "../apps/web/src/lib/http-range";
import { compareVsBox, reelsClips, reelsDesignDuration, resolveReelsDesign, type ReelsDesignKind } from "../packages/template-engine/src";
import { captureReelsDesign, probeReelsMedia, reelsDesignFfmpegArgs } from "../apps/video-renderer/src/reels-designs";
import { MOKULTUR, mokulturFileAssets } from "./helpers/mokultur-brand";
import { viteAliases } from "./helpers/vite-aliases";
const { chromium } = createRequire(new URL("../apps/web/package.json", import.meta.url))("playwright");

/**
 * Preview vs MP4 for each reels design, with moved and resized elements and the animated states:
 * the editor (CanvaEditor in Vite, the clips served with ranges, seeked to a frame) against that
 * frame of the real render (Chromium capture + ffmpeg graph). Compares ink boxes per part (the clips,
 * the quote words revealed so far, the credit, labels, VS, the fact card's text and badge) and the
 * mean colour of the animated parts (a word mid-fade, the darkened waiting clip, a fact fading in).
 * REELS_DESIGN_PARITY_EVIDENCE keeps frames, previews, side-by-sides and the numbers.
 */
const PORT = 3149;
type Box = { left: number; top: number; width: number; height: number };
type Rgb = (r: number, g: number, b: number) => boolean;
const WORDS = [{ start: 0.5, end: 1, text: "Kalau" }, { start: 1, end: 1.5, text: "besok" }, { start: 1.5, end: 2, text: "kota" }, { start: 2, end: 2.5, text: "ini" }, { start: 2.5, end: 3, text: "hilang," }];
const CASES: Record<string, { config: Record<string, unknown>; times: number[]; secondary?: boolean }> = {
  // The clip narrower (its height follows), moved right; the text block lower and smaller.
  quote: {
    config: { layoutStyle: "reels-quote", quoteText: "Kalau besok kota ini hilang,", quoteOriginal: "明日この街が消えても", quoteCharacter: "Aoi", quoteSeries: "Kota Senja", quoteEpisode: "7",
      quoteTiming: { start: 0.5, end: 3, words: WORDS, language: "id" }, revealFade: 0.3, boxWidth: 800, boxHeight: 872, boxX: 40, boxTop: 240, textTop: 1260, textScale: 0.9, mediaFocusX: 30, mediaZoom: 1.2 },
    times: [1.4, 1.6, 3.5],
  },
  // Quote with a colour background, a **bold** word in its colour, extra text and the footer.
  quoteStyled: {
    config: { layoutStyle: "reels-quote", quoteText: "Kalau **besok** kota ini hilang,", quoteSubtext: "Sumber: Kota Senja", bgMode: "color", bgColor: "#1B2A4A",
      quoteBoldColor: "#FF5A5F", footerType: "official-socials", footerTone: "light", quoteTiming: { start: 0.5, end: 3, words: WORDS, language: "id" }, revealFade: 0.3,
      boxWidth: 800, boxHeight: 872, boxX: 40, boxTop: 240, textTop: 1260, textScale: 0.9 },
    times: [1.6, 3.5],
  },
  // Bergantian; media B shorter and lower, its label and the VS moved.
  compare: {
    config: { layoutStyle: "reels-compare", headline: "Trailer 1 vs Trailer 2: **apa yang berubah?**", caption: "Palet warna lebih gelap.", secondaryAssetId: "b", playbackMode: "sequence", dimInactive: 0.5,
      frameBTop: 1050, frameBHeight: 600, labelBX: 80, labelBY: 40, vsY: 20, focusAX: 40, zoomB: 1.3 },
    times: [1, 4],
    secondary: true,
  },
  // The card higher and smaller, the clip with rounded corners; a fact mid fade-in.
  facts: {
    config: { layoutStyle: "reels-facts", cardTop: 860, cardScale: 0.9, boxRadius: 24, factTransition: 0.6, facts: [
      { title: "Latar kota digambar dari foto", body: "Fakta pertama.", source: "Buku seni", seconds: null },
      { title: "Semua latar kota digambar dari foto senja asli", body: "Tim latar memotret satu kota setiap sore selama tiga bulan.", source: "Wawancara staf", seconds: null },
    ] },
    times: [1, 2.1, 3],
  },
};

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
function mean(pixels: Buffer, win: Box): number[] {
  const sum = [0, 0, 0];
  let n = 0;
  for (let y = Math.round(win.top); y < win.top + win.height; y += 2) for (let x = Math.round(win.left); x < win.left + win.width; x += 2) { const i = (y * 1080 + x) * 3; sum[0] += pixels[i]; sum[1] += pixels[i + 1]; sum[2] += pixels[i + 2]; n++; }
  return sum.map((v) => v / n);
}
const delta = (a: Box, b: Box) => Math.max(Math.abs(a.left - b.left), Math.abs(a.top - b.top), Math.abs(a.left + a.width - b.left - b.width), Math.abs(a.top + a.height - b.top - b.height));
const grow = (b: Box, m: number): Box => ({ left: b.left - m, top: b.top - m, width: b.width + 2 * m, height: b.height + 2 * m });
const shrink = (b: Box, m: number): Box => grow(b, -m);
/** The editor draws its canvas with rounded corners and a border: compare inside them. */
const inner = (b: Box): Box => { const left = Math.max(14, b.left), top = Math.max(14, b.top); return { left, top, width: Math.min(1066, b.left + b.width) - left, height: Math.min(1906, b.top + b.height) - top }; };
const unionBox = (boxes: Box[]): Box => { const left = Math.min(...boxes.map((b) => b.left)), top = Math.min(...boxes.map((b) => b.top)); return { left, top, width: Math.max(...boxes.map((b) => b.left + b.width)) - left, height: Math.max(...boxes.map((b) => b.top + b.height)) - top }; };
/** A clip drawn at half brightness (Bergantian's waiting clip). */
const dimmed: Rgb = (r, g, b) => (r > 90 && r < 170 && g < 60 && b > 90 && b < 170) || (g > 90 && g < 170 && r < 60 && b < 60) || (b > 90 && b < 170 && r < 60 && g < 60) || (r > 90 && r < 170 && g > 90 && g < 170 && b < 60);
const clipA: Rgb = (r, g, b) => (r > 150 && g < 100 && b > 150) || (g > 150 && r < 100 && b < 100);
const clipB: Rgb = (r, g, b) => (b > 150 && r < 100 && g < 100) || (r > 150 && g > 150 && b < 100);
const white: Rgb = (r, g, b) => Math.min(r, g, b) > 200;
const yellow: Rgb = (r, g, b) => r > 190 && g > 200 && b < 110;
const dark: Rgb = (r, g, b) => Math.max(r, g, b) < 90;
const red: Rgb = (r, g, b) => r > 180 && g < 110 && b < 110;
const purple: Rgb = (r, g, b) => r > 80 && r < 130 && g > 45 && g < 85 && b > 140 && b < 190;

test("reels designs: the preview and the MP4 draw the same frame", async () => {
  const evidence = process.env.REELS_DESIGN_PARITY_EVIDENCE || await mkdtemp(join(tmpdir(), "reels-designs-parity-"));
  await mkdir(evidence, { recursive: true });
  const work = await mkdtemp(join(tmpdir(), "reels-designs-parity-work-"));
  const root = resolve("apps/web");
  const videoA = join(work, "a.mp4"), videoB = join(work, "b.mp4");
  await run(["ffmpeg", "-y", "-v", "error", "-f", "lavfi", "-i", "color=c=0xFF00FF:s=1280x720:r=30:d=4", "-f", "lavfi", "-i", "sine=frequency=440:duration=4",
    "-vf", "drawbox=x=640:y=0:w=640:h=720:color=0x00FF00:t=fill", "-c:v", "libx264", "-preset", "ultrafast", "-pix_fmt", "yuv420p", "-c:a", "aac", "-shortest", videoA]);
  await run(["ffmpeg", "-y", "-v", "error", "-f", "lavfi", "-i", "color=c=0x0000FF:s=1280x720:r=30:d=3", "-f", "lavfi", "-i", "sine=frequency=660:duration=3",
    "-vf", "drawbox=x=640:y=0:w=640:h=720:color=0xFFFF00:t=fill", "-c:v", "libx264", "-preset", "ultrafast", "-pix_fmt", "yuv420p", "-c:a", "aac", "-shortest", videoB]);
  const files = ["rd-parity.html", "rd-parity.ts", "rd-parity.vite.ts"].map((name) => resolve(root, name));
  await writeFile(files[2], `import { defineConfig } from "vite"; import { svelte } from "@sveltejs/vite-plugin-svelte"; import tailwindcss from "@tailwindcss/vite"; export default defineConfig({publicDir:"static",plugins:[tailwindcss(),svelte({configFile:false})],resolve:{alias:${JSON.stringify(viteAliases(root))}},server:{host:"127.0.0.1",port:${PORT},strictPort:true}});`);
  await writeFile(files[0], '<html><head><meta name="viewport" content="width=device-width,initial-scale=1"><link href="/fonts/google/app.css" rel="stylesheet"></head><body><div id="app"></div><script type="module" src="/rd-parity.ts"></script></body></html>');
  await writeFile(files[1], `
    import { mount } from 'svelte';
    import { writable } from 'svelte/store';
    import CanvaEditor from './src/lib/components/CanvaEditor.svelte';
    import './src/app.css';
    const { templateId, config } = JSON.parse(decodeURIComponent(location.hash.slice(1)));
    mount(CanvaEditor, { target: document.getElementById('app')!, props: {
      content: { id: 'fixture', title: 'Parity' }, output: { id: 'fixture-output', type: 'video', templateId, config: { ...config, mediaAssetId: 'a' } },
      assets: [{ id: 'a', storageKey: 'parity-a.mp4', type: 'video', role: 'source', width: 1280, height: 720, duration: 4 }, { id: 'b', storageKey: 'parity-b.mp4', type: 'video', role: 'source', width: 1280, height: 720, duration: 3 }], captions: [],
      templates: [{ id: templateId, defaultConfig: {} }], onSave: async () => {}, onRender: async () => {},
    }, context: new Map([[Symbol.for('ngomten.workspace-brand'), writable(${JSON.stringify(MOKULTUR)})]]) });
  `);
  const server = Bun.spawn([process.execPath, "x", "vite", "--config", "rd-parity.vite.ts", "--port", String(PORT)], { cwd: root, stdout: "ignore", stderr: "ignore" });
  const browser = await chromium.launch({ headless: true, ...(process.env.CHROME_PATH ? { executablePath: process.env.CHROME_PATH } : {}), args: ["--no-sandbox"] });
  const brand = await mokulturFileAssets();
  const summary: Record<string, unknown> = {};
  const failures: string[] = [];
  try {
    for (let attempt = 0; attempt < 60; attempt++) {
      try { if ((await fetch(`http://127.0.0.1:${PORT}/rd-parity.html`)).ok) break; } catch {}
      await Bun.sleep(500);
    }
    const bytes: Record<string, Buffer> = { a: await readFile(videoA), b: await readFile(videoB) };
    for (const [name, spec] of Object.entries(CASES)) {
      const kind = String(spec.config.layoutStyle).replace("reels-", "") as ReelsDesignKind;
      const caseName = name;
      const config = resolveReelsDesign(spec.config, undefined, MOKULTUR);
      // 1. Render path.
      const a = await probeReelsMedia(videoA, true, config.mediaDuration);
      const b = spec.secondary ? await probeReelsMedia(videoB, true, config.mediaDuration) : null;
      const duration = reelsDesignDuration(config, a, b);
      const dir = await mkdtemp(join(work, `${name}-`));
      const capture = await captureReelsDesign(browser, config, dir, brand, duration);
      const mp4 = join(dir, "out.mp4");
      await run(["ffmpeg", ...reelsDesignFfmpegArgs({ input: videoA, secondary: spec.secondary ? videoB : null }, capture, mp4, config, { duration, a, b }, 16, "veryfast")]);

      // 2. Editor preview, sharp (3× density), seeked to the same frame times.
      const context = await browser.newContext({ viewport: { width: 1440, height: 2400 }, deviceScaleFactor: 3 });
      for (const id of ["a", "b"]) {
        await context.route(`**/api/storage/parity-${id}.mp4`, (route: any) => {
          const all = bytes[id];
          const range = parseByteRange(route.request().headers().range || null, all.length);
          if (range === "unsatisfiable") return route.fulfill({ status: 416 });
          const body = range ? all.subarray(range.start, range.end + 1) : all;
          return route.fulfill({ status: range ? 206 : 200, contentType: "video/mp4", body, headers: { "Accept-Ranges": "bytes", "Content-Length": String(body.length), ...(range ? { "Content-Range": `bytes ${range.start}-${range.end}/${all.length}` } : {}) } });
        });
      }
      const page = await context.newPage();
      const templateId = `tmpl_reels_${kind}`;
      await page.goto(`http://127.0.0.1:${PORT}/rd-parity.html#${encodeURIComponent(JSON.stringify({ templateId, config: spec.config }))}`);
      await page.frameLocator('iframe[title="Preview template reels"]').locator("#rd-logo img").first().waitFor({ state: "visible", timeout: 30000 });
      const clips = spec.secondary ? 2 : 1;
      await page.waitForFunction((n: number) => { const v = Array.from(document.querySelectorAll(".rd-clip video")) as HTMLVideoElement[]; return v.length === n && v.every((x) => x.readyState >= 2 && x.videoWidth > 0); }, clips, { timeout: 20000 });
      await page.waitForFunction(() => { const f = document.querySelector('iframe[title="Preview template reels"]') as HTMLIFrameElement; return f?.contentDocument?.fonts.status === "loaded"; }, undefined, { timeout: 20000 });
      await page.addStyleTag({ content: ".drag-layer, .sel-handle, .sel-box { display: none !important; }" });
      await page.mouse.move(0, 0);
      const report: Record<string, any> = { config: spec.config, times: {} };
      for (const time of spec.times) {
        const frameIndex = Math.round(time * 30);
        await page.getByLabel("Posisi playback").fill(String(time));
        await page.waitForFunction(() => Array.from(document.querySelectorAll(".rd-clip video")).every((v: any) => !v.seeking && v.readyState >= 2));
        await page.waitForTimeout(500);
        const previewPng = join(evidence, `${name}-${frameIndex}-preview.png`), framePng = join(evidence, `${name}-${frameIndex}-mp4.png`);
        await page.locator(".rd-stage").screenshot({ path: previewPng });
        await run(["ffmpeg", "-y", "-v", "error", "-i", mp4, "-vf", `select=eq(n\\,${frameIndex})`, "-frames:v", "1", framePng]);
        await run(["ffmpeg", "-y", "-v", "error", "-i", previewPng, "-i", framePng, "-filter_complex", "[0:v]scale=1080:1920:flags=lanczos[a];[a][1:v]hstack=inputs=2", join(evidence, `${kind}-${frameIndex}-side-by-side.png`)]);
        const p = await rgb(previewPng), m = await rgb(framePng);
        const boxes = reelsClips(config);
        const parts: Record<string, { win: Box; match: Rgb; tolerance: number }> = {
          // The browser composites the scaled <video> with soft edges: a few px of the frame edge are not full colour.
          clipA: { win: inner(grow(boxes[0].box, 12)), match: kind === "compare" && time >= 3 ? dimmed : clipA, tolerance: 4 },
        };
        const means: Record<string, { win: Box; tolerance: number }> = {};
        if (kind === "quote") {
          const text = { left: 60, top: config.textTop - 20, width: 1000, height: 660 };
          // The quote's own line(s): inside the words' boxes (the original line below is translucent white).
          parts.words = { win: shrink(unionBox(capture.unitBoxes), 8), match: white, tolerance: 6 };
          parts.credit = { win: text, match: yellow, tolerance: 6 };
          // A word mid-fade (time 1.6: "kota" at a third), the same grey in both.
          if (caseName === "quote") means.fading = { win: shrink(capture.unitBoxes[2], 6), tolerance: 10 };
        }
        if (caseName === "quoteStyled") {
          // The colour background (left of the clip), the bold word in its colour, the white footer.
          means.background = { win: { left: 20, top: 420, width: 110, height: 380 }, tolerance: 6 };
          parts.bold = { win: shrink(capture.unitBoxes[1], 4), match: red, tolerance: 6 };
          // Away from the preview's rounded corners (the page around them is white too).
          parts.footer = { win: { left: 120, top: 1920 - 70 - 40 - 20, width: 840, height: 80 }, match: white, tolerance: 6 };
        }
        if (kind === "compare") {
          parts.clipB = { win: inner(grow(boxes[1].box, 12)), match: time < 3 ? dimmed : clipB, tolerance: 4 };
          parts.labelB = { win: { left: boxes[1].box.left, top: boxes[1].box.top, width: 500, height: 200 }, match: yellow, tolerance: 4 };
          parts.vs = { win: grow(compareVsBox(config), 30), match: red, tolerance: 4 };
          parts.headline = { win: { left: 0, top: 150, width: 1080, height: 200 }, match: yellow, tolerance: 6 };
          // The waiting clip, darkened: the same mean colour inside each frame.
          means.clipAInside = { win: shrink(boxes[0].box, 30), tolerance: 12 };
          means.clipBInside = { win: shrink(boxes[1].box, 30), tolerance: 12 };
        }
        if (kind === "facts") {
          const card = capture.unitBoxes[0];
          parts.cardText = { win: { ...card, top: card.top + 100, height: card.height - 100 }, match: dark, tolerance: 6 };
          parts.badge = { win: card, match: purple, tolerance: 4 };
          means.card = { win: shrink(card, 10), tolerance: 6 };
        }
        const result: Record<string, any> = {};
        for (const [name, { win, match, tolerance }] of Object.entries(parts)) {
          const pa = ink(p, win, match), ma = ink(m, win, match);
          result[name] = { preview: pa, mp4: ma, delta: pa && ma ? delta(pa, ma) : pa === ma ? 0 : null, tolerance };
          if (result[name].delta === null || result[name].delta > tolerance) failures.push(`${caseName} ${time}s ${name}: ${JSON.stringify(result[name])}`);
        }
        for (const [name, { win, tolerance }] of Object.entries(means)) {
          const pm = mean(p, win), mm = mean(m, win);
          const diff = Math.max(...pm.map((v, i) => Math.abs(v - mm[i])));
          result[name] = { preview: pm.map((v) => Math.round(v)), mp4: mm.map((v) => Math.round(v)), delta: Math.round(diff * 10) / 10, tolerance };
          if (diff > tolerance) failures.push(`${caseName} ${time}s ${name}: ${JSON.stringify(result[name])}`);
        }
        report.times[time] = result;
      }
      await context.close();
      await writeFile(join(evidence, `${name}-parity.json`), JSON.stringify(report, null, 2));
      summary[name] = Object.fromEntries(Object.entries(report.times).map(([time, parts]: [string, any]) => [time, Object.fromEntries(Object.entries(parts).map(([name, r]: [string, any]) => [name, r.delta]))]));
      console.log(`${name}: ${JSON.stringify(summary[name])}`);
    }
    await writeFile(join(evidence, "summary.json"), JSON.stringify(summary, null, 2));
    console.log(`Reels design parity evidence: ${evidence}`);
    expect(failures).toEqual([]);
  } finally {
    await browser.close();
    server.kill();
    await Promise.all(files.map((file) => unlink(file).catch(() => {})));
  }
}, 600000);
