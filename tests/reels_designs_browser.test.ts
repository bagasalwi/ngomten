import { expect, test } from "bun:test";
import { createRequire } from "node:module";
import { writeFile, unlink, mkdir, mkdtemp, readFile } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join, resolve } from "node:path";
import { parseByteRange } from "../apps/web/src/lib/http-range";
import { REELS_DESIGNS } from "../packages/template-engine/src";
import { MOKULTUR } from "./helpers/mokultur-brand";
import { installTaskReveal, openTask } from "./helpers/studio-tasks";
import { viteAliases } from "./helpers/vite-aliases";
const { chromium } = createRequire(new URL("../apps/web/package.json", import.meta.url))("playwright");

/**
 * Reels Quote, Compare and Facts in the editor (CanvaEditor in Vite, saves in localStorage; the
 * server routes are stubbed): Ambil dari subtitle and Saran terjemahan, the reveal following the
 * playhead, switching designs (texts stay), media B from the content, an upload and a second link,
 * Bersamaan/Bergantian, Saran AI drafts, adding and removing facts, the render guard (sources and
 * drafts), drag and resize in the preview, and the saved config surviving a reload. Screenshots of
 * every design at 1440 px and 375 px go to REELS_DESIGN_SCREENSHOTS.
 */
const PORT = 3018;
const saved = () => JSON.parse(localStorage.getItem("rd-config") || "{}");
const WORDS = [{ start: 1.0, end: 1.4, text: "Kalau" }, { start: 1.4, end: 1.8, text: "besok" }, { start: 1.8, end: 2.2, text: "kota" }, { start: 2.2, end: 2.6, text: "ini" }, { start: 2.6, end: 3.0, text: "hilang," }];
const TRANSCRIPT = {
  id: "trn_1", assetId: "clip", kind: "speech", status: "ready", language: "ja",
  lines: [
    { start: 0.2, end: 0.9, text: "おはよう" },
    { start: 1.0, end: 3.0, text: "明日この街が消えても", words: [{ start: 1.0, end: 1.5, text: "明日" }, { start: 1.5, end: 2.0, text: "この街が" }, { start: 2.0, end: 3.0, text: "消えても" }] },
  ],
};

test("reels designs editor: subtitles, translation, media B, playback modes, facts, drag, resize, persist", async () => {
  const root = resolve("apps/web");
  const shots = process.env.REELS_DESIGN_SCREENSHOTS || await mkdtemp(join(tmpdir(), "reels-designs-browser-"));
  await mkdir(shots, { recursive: true });
  const work = await mkdtemp(join(tmpdir(), "reels-designs-browser-work-"));
  const run = async (args: string[]) => { const child = Bun.spawn(args, { stdout: "ignore", stderr: "pipe" }); const [err, code] = await Promise.all([new Response(child.stderr).text(), child.exited]); if (code) throw new Error(err.slice(-800)); };
  const clip = join(work, "clip.mp4");
  await run(["ffmpeg", "-y", "-v", "error", "-f", "lavfi", "-i", "color=c=0x5B2A86:s=1280x720:r=30:d=4", "-f", "lavfi", "-i", "sine=frequency=440:duration=4",
    "-vf", "drawbox=x=640:y=0:w=640:h=720:color=0xFFD38A:t=fill", "-c:v", "libx264", "-preset", "ultrafast", "-pix_fmt", "yuv420p", "-c:a", "aac", "-shortest", clip]);
  const clipBytes = await readFile(clip);
  const files = ["reels-designs.html", "reels-designs.ts", "reels-designs.vite.ts"].map((name) => resolve(root, name));
  await writeFile(files[2], `import { defineConfig } from "vite"; import { svelte } from "@sveltejs/vite-plugin-svelte"; import tailwindcss from "@tailwindcss/vite"; export default defineConfig({publicDir:"static",plugins:[tailwindcss(),svelte({configFile:false})],resolve:{alias:${JSON.stringify(viteAliases(root))}},server:{host:"127.0.0.1",port:${PORT},strictPort:true}});`);
  await writeFile(files[0], '<html><head><meta name="viewport" content="width=device-width,initial-scale=1"><link href="/fonts/google/app.css" rel="stylesheet"></head><body><div id="app"></div><script type="module" src="/reels-designs.ts"></script></body></html>');
  await writeFile(files[1], `
    import { mount } from 'svelte';
    import { writable } from 'svelte/store';
    import CanvaEditor from './src/lib/components/CanvaEditor.svelte';
    import './src/app.css';
    const stored = JSON.parse(localStorage.getItem('rd-config') || 'null');
    const config = stored || { layoutStyle: 'reels-quote', mediaAssetId: 'clip' };
    const templateId = localStorage.getItem('rd-template') || 'tmpl_reels_quote';
    (window as any).editor = mount(CanvaEditor, { target: document.getElementById('app')!, props: {
      content: { id: 'fixture', title: 'Kota Senja' }, output: { id: 'fixture-output', type: 'video', templateId, config },
      assets: [
        { id: 'clip', storageKey: 'reels-clip.mp4', type: 'video', role: 'source', originalFilename: 'trailer-1.mp4', width: 1280, height: 720, duration: 4 },
        { id: 'still', storageKey: 'reels-still.svg', type: 'image', role: 'source', originalFilename: 'poster.svg', width: 1920, height: 1080 },
        { id: 'frame', storageKey: 'reels-frame.svg', type: 'image', role: 'frame', originalFilename: 'frame-2s.jpg', width: 1280, height: 720 },
      ], captions: [],
      templates: ${JSON.stringify(REELS_DESIGNS.map((d) => ({ id: d.id, name: `Mokultur ${d.name}`, isActive: true, defaultConfig: {} })))},
      onSave: async (config: any, templateId: string) => { localStorage.setItem('rd-config', JSON.stringify(config)); localStorage.setItem('rd-template', templateId); },
      onRender: async () => { (window as any).renderRequested = true; },
    // The content page gives the editor its header, where its messages are.
    }, context: new Map<any, any>([[Symbol.for('ngomten.workspace-brand'), writable(${JSON.stringify(MOKULTUR)})], ['editor-chrome', writable({ title: 'Uji', subtitle: '', backHref: '/content', onCaption: null, items: [] })]]) });
  `);
  const server = Bun.spawn([process.execPath, "x", "vite", "--config", "reels-designs.vite.ts", "--port", String(PORT)], { cwd: root, stdout: "ignore", stderr: "ignore" });
  const browser = await chromium.launch({ headless: true, ...(process.env.CHROME_PATH ? { executablePath: process.env.CHROME_PATH } : {}), args: ["--no-sandbox"] });
  try {
    for (let attempt = 0; attempt < 60; attempt++) {
      try { if ((await fetch(`http://127.0.0.1:${PORT}/reels-designs.html`)).ok) break; } catch {}
      await Bun.sleep(500);
    }
    const context = await browser.newContext({ viewport: { width: 1440, height: 1100 } });
    const svg = (fill: string) => `<svg xmlns="http://www.w3.org/2000/svg" width="1920" height="1080"><rect width="1920" height="1080" fill="${fill}"/><circle cx="1300" cy="380" r="200" fill="#ffd38a"/></svg>`;
    await context.route("**/api/storage/reels-clip.mp4", (route: any) => {
      const range = parseByteRange(route.request().headers().range || null, clipBytes.length);
      if (range === "unsatisfiable") return route.fulfill({ status: 416 });
      const bytes = range ? clipBytes.subarray(range.start, range.end + 1) : clipBytes;
      return route.fulfill({ status: range ? 206 : 200, contentType: "video/mp4", body: bytes, headers: { "Accept-Ranges": "bytes", "Content-Length": String(bytes.length), ...(range ? { "Content-Range": `bytes ${range.start}-${range.end}/${clipBytes.length}` } : {}) } });
    });
    for (const [name, fill] of [["still", "#1b5e8a"], ["frame", "#2a8a5b"], ["upload", "#8a2a2a"], ["link", "#8a6a2a"]]) {
      await context.route(`**/api/storage/reels-${name}.svg`, (route: any) => route.fulfill({ contentType: "image/svg+xml", body: svg(fill) }));
    }
    const calls: Record<string, any[]> = { transcripts: [], translate: [], facts: [], upload: [], importPost: [], importGet: [] };
    await context.route("**/api/content/fixture/transcripts**", (route: any) => { calls.transcripts.push(route.request().url()); return route.fulfill({ contentType: "application/json", body: JSON.stringify({ transcripts: [TRANSCRIPT] }) }); });
    await context.route("**/api/outputs/fixture-output/quote-translate", (route: any) => {
      calls.translate.push(JSON.parse(route.request().postData() || "{}"));
      return route.fulfill({ contentType: "application/json", body: JSON.stringify(calls.translate.length === 1 ? { translation: "Kalau besok kota ini hilang," } : { translation: null, message: "AI tidak memberi terjemahan untuk baris ini. Ketik terjemahannya sendiri." }) });
    });
    await context.route("**/api/outputs/fixture-output/facts-suggest", (route: any) => {
      calls.facts.push(true);
      return route.fulfill({ contentType: "application/json", body: JSON.stringify({ drafts: [
        { title: "Latar kota digambar dari foto", body: "Tim memotret kota setiap sore.", source: "", seconds: null, draft: true },
        { title: "Musiknya direkam di gereja", body: "Paduan suara direkam di gereja tua.", source: "", seconds: null, draft: true },
      ] }) });
    });
    await context.route("**/api/content/fixture/assets", async (route: any) => {
      const body = route.request().postDataBuffer()?.toString("latin1") || "";
      calls.upload.push({ accept: body.includes('name="accept"') && body.includes("video"), video: body.includes("video/mp4") });
      return route.fulfill({ status: 201, contentType: "application/json", body: JSON.stringify({ asset: { id: "uploaded", storageKey: "reels-upload.svg", type: "image", role: "source", originalFilename: "trailer-2.png", width: 1920, height: 1080 }, reused: false }) });
    });
    await context.route("**/api/content/fixture/assets/import**", async (route: any) => {
      if (route.request().method() === "POST") {
        calls.importPost.push(JSON.parse(route.request().postData() || "{}"));
        return route.fulfill({ status: 202, contentType: "application/json", body: JSON.stringify({ status: "pending", jobId: "job_import" }) });
      }
      calls.importGet.push(route.request().url());
      return route.fulfill({ contentType: "application/json", body: JSON.stringify(calls.importGet.length < 2 ? { status: "pending" }
        : { status: "completed", asset: { id: "ast_link_fixture_x", storageKey: "reels-link.svg", type: "image", role: "source", originalFilename: "video-link.mp4", width: 1920, height: 1080 } }) });
    });
    const page = await context.newPage();
    const errors: string[] = [];
    page.on("pageerror", (error: Error) => { errors.push(error.message); console.log("Browser error:", error.message); });
    await page.goto(`http://127.0.0.1:${PORT}/reels-designs.html`);
    const overlay = page.frameLocator('iframe[title="Preview template reels"]');
    // Controls of another task open that task first (see installTaskReveal).
    installTaskReveal(page);
    const contentTab = page.getByRole("tab", { name: "Teks", exact: true });
    const styleTab = page.getByRole("tab", { name: "Media & Gaya", exact: true });
    const toContent = async () => { if (await contentTab.count()) await contentTab.click(); };
    const toStyle = async () => { if (await styleTab.count()) await styleTab.click(); };
    const seekTo = async (time: number) => {
      await page.getByLabel("Posisi playback").fill(String(time));
      await page.waitForTimeout(250);
    };
    const opacityOf = (id: string) => page.evaluate((unit: string) => {
      const frame = document.querySelector('iframe[title="Preview template reels"]') as HTMLIFrameElement;
      const el = frame?.contentDocument?.getElementById(unit);
      return el ? Number(getComputedStyle(el).opacity) : -1;
    }, id);
    /** The editor at 375 px (no sideways scroll), then back at 1440 px. */
    const phone = async (design: string) => {
      await page.setViewportSize({ width: 375, height: 812 });
      await page.waitForTimeout(600);
      expect({ design, fits: await page.evaluate(() => document.documentElement.scrollWidth <= window.innerWidth) }).toEqual({ design, fits: true });
      await page.screenshot({ path: join(shots, `${design}-mobile.png`), fullPage: true });
      await page.setViewportSize({ width: 1440, height: 1100 });
      await page.waitForTimeout(400);
    };
    const dragBy = async (name: RegExp, dx: number, dy: number) => {
      const handle = page.getByRole("button", { name });
      const box = (await handle.boundingBox())!;
      const scale = (await page.locator(".rd-stage").boundingBox())!.width / 1080;
      // Grab the handle where nothing lies over it: 60 export px below its top edge is also the
      // lower edge of the VS badge over media B, and which of the two wins there depends on the
      // size the canvas is drawn at.
      const label = await handle.getAttribute("aria-label");
      const grips = [60, 120, 180, 240].map((px) => Math.min(box.height / 2, px * scale));
      const free = await page.evaluate(({ x, top, offsets, label }: { x: number; top: number; offsets: number[]; label: string | null }) =>
        offsets.findIndex((offset) => document.elementFromPoint(x, top + offset)?.closest("button")?.getAttribute("aria-label") === label),
        { x: box.x + box.width / 2, top: box.y, offsets: grips, label });
      const grip = grips[Math.max(0, free)];
      await page.mouse.move(box.x + box.width / 2, box.y + grip);
      await page.mouse.down();
      await page.mouse.move(box.x + box.width / 2 + (dx * scale) / 2, box.y + grip + (dy * scale) / 2, { steps: 4 });
      await page.mouse.move(box.x + box.width / 2 + dx * scale, box.y + grip + dy * scale, { steps: 4 });
      await page.mouse.up();
    };
    try {
      // ------------------------------------------------------------ Quote
      await page.getByRole("heading", { name: "Kutipan", exact: true }).waitFor({ timeout: 30000 });
      await overlay.locator("#rd-logo img").first().waitFor({ state: "visible", timeout: 30000 });
      await toContent();
      await page.getByRole("button", { name: "Ambil dari subtitle" }).click();
      await page.getByRole("option", { name: /明日この街が消えても/ }).click();
      await page.waitForFunction(() => { const c = JSON.parse(localStorage.getItem("rd-config") || "{}"); return c.quoteTiming?.words?.length === 3 && c.quoteOriginal === "明日この街が消えても"; });
      expect(calls.transcripts[0]).toContain("kind=speech");
      expect(calls.transcripts[0]).toContain("assetId=clip");
      await page.getByText("Ketik terjemahan kutipannya, atau pakai Saran terjemahan.").waitFor();
      await page.getByRole("button", { name: "Saran terjemahan" }).click();
      await page.getByRole("button", { name: /Saran AI: Kalau besok kota ini hilang,/ }).click();
      await page.waitForFunction(() => JSON.parse(localStorage.getItem("rd-config") || "{}").quoteText === "Kalau besok kota ini hilang,");
      expect(calls.translate[0]).toEqual({ text: "明日この街が消えても", language: "ja" });
      // A second request the AI declines: a plain message.
      await page.getByRole("button", { name: "Saran terjemahan" }).click();
      await page.getByText("AI tidak memberi terjemahan untuk baris ini. Ketik terjemahannya sendiri.").waitFor();
      await page.getByLabel("Teks kutipan", { exact: true }).fill("Kalau besok kota ini hilang, aku mau mengingat senjanya.");
      await page.getByLabel("Nama karakter", { exact: true }).fill("Aoi");
      await page.getByLabel("Seri", { exact: true }).fill("Kota Senja");
      await page.getByLabel("Episode", { exact: true }).fill("7");
      await page.waitForFunction(() => JSON.parse(localStorage.getItem("rd-config") || "{}").quoteEpisode === "7");
      await overlay.locator("#rq-credit", { hasText: "Aoi · Kota Senja, Episode 7" }).waitFor();
      // The words follow the playhead: none before the line, the first at 1.2 s, all after it.
      await page.waitForFunction(() => { const v = document.querySelector('.rd-clip video') as HTMLVideoElement; return v && v.readyState >= 2; });
      await seekTo(0.5);
      expect(await opacityOf("rd-unit-0")).toBe(0);
      await seekTo(1.6);
      expect(await opacityOf("rd-unit-0")).toBe(1);
      expect(await opacityOf("rd-unit-8")).toBe(0);
      await seekTo(3.5);
      expect(await opacityOf("rd-unit-8")).toBe(1);
      await page.locator(".rd-stage").screenshot({ path: join(shots, "quote-preview.png") });
      // Drag the quote block down 40 px, then make it bigger with +.
      const before = await page.evaluate(saved);
      await dragBy(/^Kutipan: geser/, 0, 40);
      await page.waitForFunction((top: number) => Math.abs(JSON.parse(localStorage.getItem("rd-config") || "{}").textTop - top - 40) <= 2, before.textTop);
      await page.getByRole("button", { name: "Perbesar kutipan" }).click();
      await page.waitForFunction(() => JSON.parse(localStorage.getItem("rd-config") || "{}").textScale === 1.05);
      await page.getByRole("button", { name: "Selesai" }).click();
      // The clip frame: + keeps its aspect; the bottom edge sets its height.
      await page.getByRole("button", { name: /^Video: geser/ }).focus();
      await page.getByRole("button", { name: "Perkecil video" }).click();
      await page.waitForFunction(() => { const c = JSON.parse(localStorage.getItem("rd-config") || "{}"); return c.boxWidth === 890 && c.boxHeight === 970; });
      const edge = page.getByRole("button", { name: "Ubah tinggi video: tarik ke atas atau bawah" });
      const edgeBox = (await edge.boundingBox())!;
      const scale = (await page.locator(".rd-stage").boundingBox())!.width / 1080;
      await page.mouse.move(edgeBox.x + edgeBox.width / 2, edgeBox.y + edgeBox.height / 2);
      await page.mouse.down();
      await page.mouse.move(edgeBox.x + edgeBox.width / 2, edgeBox.y + edgeBox.height / 2 - 60 * scale, { steps: 5 });
      await page.mouse.up();
      await page.waitForFunction(() => Math.abs(JSON.parse(localStorage.getItem("rd-config") || "{}").boxHeight - 910) <= 4);
      await page.getByRole("button", { name: "Selesai" }).click();
      await page.screenshot({ path: join(shots, "quote-desktop.png"), fullPage: true });
      await phone("quote");

      // ------------------------------------------------------------ Compare
      await openTask(page, "Template");
      await page.getByRole("button", { name: "Pakai template Mokultur Reels Compare", exact: true }).click();
      await page.waitForFunction(() => JSON.parse(localStorage.getItem("rd-config") || "{}").layoutStyle === "reels-compare");
      expect(await page.evaluate(() => localStorage.getItem("rd-template"))).toBe("tmpl_reels_compare");
      await openTask(page, "Ekspor");
      await toContent();
      // The quote stays with the output across designs.
      expect((await page.evaluate(saved)).quoteText).toBe("Kalau besok kota ini hilang, aku mau mengingat senjanya.");
      await page.getByRole("heading", { name: "Judul", exact: true }).waitFor();
      await page.getByRole("textbox", { name: "Judul", exact: true }).fill("Trailer 1 vs Trailer 2: **apa yang berubah?**");
      await page.getByRole("textbox", { name: "Keterangan", exact: true }).fill("Palet warna lebih gelap, suasana kota jadi malam hari.");
      await page.getByLabel("Label B", { exact: true }).fill("TRAILER 2");
      await page.waitForFunction(() => JSON.parse(localStorage.getItem("rd-config") || "{}").caption?.startsWith("Palet"));
      await overlay.locator("#rc-headline span", { hasText: "apa yang berubah?" }).waitFor();
      // Render guard: media B is required.
      await page.evaluate(() => (window as any).editor.renderSavedOutput());
      await page.getByText("Pilih media B sebelum render.").first().waitFor();
      expect(await page.evaluate(() => (window as any).renderRequested)).toBeUndefined();
      // Media B: a video frame of the content, then an upload, then a second link.
      await toStyle();
      await page.getByRole("button", { name: /frame-2s\.jpg/ }).click();
      await page.waitForFunction(() => JSON.parse(localStorage.getItem("rd-config") || "{}").secondaryAssetId === "frame");
      await page.locator('.rd-clip[data-clip="b"] img').waitFor();
      await page.locator('label', { hasText: 'Unggah media B' }).locator('input[type="file"]').setInputFiles({ name: "trailer-2.mp4", mimeType: "video/mp4", buffer: clipBytes.subarray(0, 4096) });
      await page.waitForFunction(() => JSON.parse(localStorage.getItem("rd-config") || "{}").secondaryAssetId === "uploaded");
      expect(calls.upload[0]).toEqual({ accept: true, video: true });
      await page.getByRole("group", { name: "Media B" }).getByRole("button", { name: /trailer-2\.png/ }).waitFor();
      await page.getByLabel("Atau tempel link video kedua").fill("https://www.youtube.com/watch?v=dQw4w9WgXcQ");
      await page.getByRole("button", { name: "Impor" }).click();
      await page.waitForFunction(() => JSON.parse(localStorage.getItem("rd-config") || "{}").secondaryAssetId === "ast_link_fixture_x", undefined, { timeout: 20000 });
      expect(calls.importPost[0]).toEqual({ url: "https://www.youtube.com/watch?v=dQw4w9WgXcQ" });
      await page.getByText("Video dari link siap dipakai sebagai media B.").waitFor();
      // Bergantian: A, then B; the waiting one is darker.
      await page.getByRole("button", { name: "Bergantian", exact: true }).click();
      await page.waitForFunction(() => JSON.parse(localStorage.getItem("rd-config") || "{}").playbackMode === "sequence");
      await seekTo(1);
      expect(await page.locator('.rd-clip[data-clip="b"] .rd-dim').count()).toBe(1);
      expect(await page.locator('.rd-clip[data-clip="a"] .rd-dim').count()).toBe(0);
      await seekTo(6);
      expect(await page.locator('.rd-clip[data-clip="a"] .rd-dim').count()).toBe(1);
      expect(await page.locator('.rd-clip[data-clip="b"] .rd-dim').count()).toBe(0);
      // Drag media B up 20 px and label B right 30 px.
      const compareBefore = await page.evaluate(saved);
      await dragBy(/^Media B: geser/, 0, -20);
      await page.waitForFunction((top: number) => Math.abs(JSON.parse(localStorage.getItem("rd-config") || "{}").frameBTop - (top - 20)) <= 2, compareBefore.frameBTop);
      await dragBy(/^Label B: geser/, 30, 0);
      await page.waitForFunction((x: number) => Math.abs(JSON.parse(localStorage.getItem("rd-config") || "{}").labelBX - (x + 30)) <= 2, compareBefore.labelBX);
      await page.getByRole("button", { name: "Selesai" }).click();
      await seekTo(1);
      await page.locator(".rd-stage").screenshot({ path: join(shots, "compare-preview.png") });
      await page.screenshot({ path: join(shots, "compare-desktop.png"), fullPage: true });
      await phone("compare");

      // ------------------------------------------------------------ Facts
      await openTask(page, "Template");
      await page.getByRole("button", { name: "Pakai template Mokultur Reels Facts", exact: true }).click();
      await page.waitForFunction(() => JSON.parse(localStorage.getItem("rd-config") || "{}").layoutStyle === "reels-facts");
      await openTask(page, "Ekspor");
      await toContent();
      await page.getByRole("button", { name: "Saran AI" }).click();
      await page.getByText(/2 draf AI ditambahkan/).waitFor();
      await page.waitForFunction(() => JSON.parse(localStorage.getItem("rd-config") || "{}").facts?.[0]?.draft === true);
      let facts = (await page.evaluate(saved)).facts;
      expect(facts.map((f: any) => [f.title, f.source, f.draft])).toEqual([["Latar kota digambar dari foto", "", true], ["Musiknya direkam di gereja", "", true]]);
      expect(await page.getByText("Draf AI · periksa dulu").count()).toBe(2);
      // Add a third fact, remove it, add it again with a fixed duration.
      await page.getByRole("button", { name: /^Tambah fakta/ }).click();
      await page.waitForFunction(() => JSON.parse(localStorage.getItem("rd-config") || "{}").facts.length === 3);
      await page.getByRole("button", { name: "Hapus fakta #3" }).click();
      await page.waitForFunction(() => JSON.parse(localStorage.getItem("rd-config") || "{}").facts.length === 2);
      await page.getByRole("button", { name: /^Tambah fakta/ }).click();
      await page.getByLabel("Judul fakta #3").fill("Semua latar kota digambar dari foto senja asli");
      await page.getByLabel("Isi fakta #3").fill("Tim latar memotret satu kota setiap sore selama tiga bulan.");
      await page.getByLabel("Sumber fakta #3 (wajib)").fill("wawancara staf · contoh");
      await page.getByLabel("Durasi (detik)").nth(2).fill("1");
      await page.getByLabel("Durasi (detik)").nth(2).press("Tab");
      await page.waitForFunction(() => JSON.parse(localStorage.getItem("rd-config") || "{}").facts[2]?.seconds === 1);
      // Render guard: a missing source, then an unchecked draft.
      await page.evaluate(() => (window as any).editor.renderSavedOutput());
      await page.getByText("Fakta #1 belum punya sumber. Isi sumbernya sebelum render.").first().waitFor();
      await page.getByLabel("Sumber fakta #1 (wajib)").fill("Buku seni resmi");
      await page.getByLabel("Sumber fakta #2 (wajib)").fill("Wawancara komposer");
      await page.waitForFunction(() => JSON.parse(localStorage.getItem("rd-config") || "{}").facts[1].source === "Wawancara komposer");
      await page.evaluate(() => (window as any).editor.renderSavedOutput());
      await page.getByText("Fakta #1 masih draf dari AI. Periksa isinya lalu tandai sudah diperiksa sebelum render.").first().waitFor();
      expect(await page.evaluate(() => (window as any).renderRequested)).toBeUndefined();
      await page.getByRole("button", { name: "Sudah saya periksa" }).first().click();
      await page.getByRole("button", { name: "Sudah saya periksa" }).first().click();
      await page.waitForFunction(() => JSON.parse(localStorage.getItem("rd-config") || "{}").facts.every((f: any) => !f.draft));
      // The card changes with the playhead (4 s clip: 1.5 s, 1.5 s, then the fixed 1 s).
      await seekTo(0.5);
      expect([await opacityOf("rd-unit-0"), await opacityOf("rd-unit-1"), await opacityOf("rd-unit-2")]).toEqual([1, 0, 0]);
      await seekTo(2.2);
      expect([await opacityOf("rd-unit-0"), await opacityOf("rd-unit-1"), await opacityOf("rd-unit-2")]).toEqual([0, 1, 0]);
      await seekTo(3.6);
      expect([await opacityOf("rd-unit-0"), await opacityOf("rd-unit-1"), await opacityOf("rd-unit-2")]).toEqual([0, 0, 1]);
      // Drag the card up 30 px.
      const factsBefore = await page.evaluate(saved);
      await dragBy(/^Kartu: geser/, 0, -30);
      await page.waitForFunction((top: number) => Math.abs(JSON.parse(localStorage.getItem("rd-config") || "{}").cardTop - (top - 30)) <= 2, factsBefore.cardTop);
      await page.getByRole("button", { name: "Selesai" }).click();
      await page.evaluate(() => (window as any).editor.renderSavedOutput());
      await page.waitForFunction(() => (window as any).renderRequested === true);
      await seekTo(2.2);
      await page.locator(".rd-stage").screenshot({ path: join(shots, "facts-preview.png") });
      await page.screenshot({ path: join(shots, "facts-desktop.png"), fullPage: true });

      // ------------------------------------------------------------ Persistence
      const last = await page.evaluate(saved);
      await page.reload();
      await overlay.locator("#rf-card").waitFor({ timeout: 30000 });
      await page.waitForTimeout(800);
      const reloaded = await page.evaluate(saved);
      for (const key of ["layoutStyle", "cardTop", "facts", "quoteText", "quoteTiming", "textTop", "textScale", "boxWidth", "boxHeight", "secondaryAssetId", "playbackMode", "frameBTop", "labelBX", "headline", "caption"]) {
        expect({ key, value: reloaded[key] }).toEqual({ key, value: last[key] });
      }
      expect(await overlay.locator("#rd-unit-2", { hasText: "Semua latar kota" }).count()).toBe(1);

      await phone("facts");
      expect(errors).toEqual([]);
      console.log(`Reels design screenshots: ${shots}`);
    } catch (failure) {
      await page.screenshot({ path: join(shots, "failure.png"), fullPage: true }).catch(() => {});
      console.log("Alerts:", await page.locator('[role="alert"]').allInnerTexts().catch(() => []), "saved:", JSON.stringify(await page.evaluate(saved).catch(() => ({}))).slice(0, 600));
      throw failure;
    }
  } finally {
    await browser.close();
    server.kill();
    await Promise.all(files.map((file) => unlink(file).catch(() => {})));
  }
}, 300000);
