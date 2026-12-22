import { expect, test } from "bun:test";
import { createRequire } from "node:module";
import { mkdir, mkdtemp, rm, unlink, writeFile } from "node:fs/promises";
import { tmpdir } from "node:os";
import { resolve } from "node:path";
import { parseByteRange } from "../apps/web/src/lib/http-range";
import { makeLayer } from "../packages/template-engine/src";
import { MOKULTUR } from "./helpers/mokultur-brand";
const { chromium } = createRequire(new URL("../apps/web/package.json", import.meta.url))("playwright");

/**
 * Potong video in the real editor, one design after another (tahap 3d): the timeline has the Video
 * row with the kept part, the preview starts and loops inside it, dragging the end saves the cut,
 * and opening the editor again still has it. VIDEO_CUT_SHOTS=<dir> keeps a screenshot per design.
 */
const doc = { version: 1, format: "9:16", background: "#000000", layers: [
  makeLayer("video", { x: 0, y: 0, w: 1080, h: 1920 }, "v"),
  makeLayer("glass", { group: "Kartu", x: 56, y: 1020, w: 968, h: 460, blur: 40 }, "g"),
  makeLayer("text", { group: "Kartu", bind: "title", x: 112, y: 1166, w: 856, h: 218 }, "t"),
] };
const lyrics = { status: "ready", lines: [{ start: 1, end: 3, text: "Baris satu" }, { start: 3, end: 5, text: "Baris dua" }] };
const quoteTiming = { start: 3, end: 5, words: [{ start: 3, end: 3.5, text: "Satu" }, { start: 3.5, end: 4.5, text: "dua" }] };
const DESIGNS: Array<{ name: string; templateId: string; config: Record<string, unknown> }> = [
  { name: "classic-white", templateId: "tmpl_classic_white_reels", config: { layoutStyle: "classic-white" } },
  { name: "reels-card", templateId: "tmpl_reels_card", config: { layoutStyle: "reels-card", cardStartSeconds: 2, cardDurationSeconds: 2, mediaFit: "cover" } },
  { name: "headline-top", templateId: "tmpl_news_headline_top", config: { layoutStyle: "headline-top" } },
  { name: "highlight-reels", templateId: "tmpl_highlight_reels", config: { layoutStyle: "highlight-reels" } },
  { name: "kutipan-reels", templateId: "tmpl_kutipan_reels", config: { layoutStyle: "kutipan-reels", source: "© Uji" } },
  { name: "layers-reel", templateId: "tmpl_layers_reel", config: { layoutStyle: "layers-reel", layerDoc: doc, layerCardStart: 3, layerCardDuration: 2 } },
  { name: "reels-quote", templateId: "tmpl_reels_quote", config: { layoutStyle: "reels-quote", quoteText: "Satu dua", quoteReveal: true, quoteTiming } },
  { name: "reels-facts", templateId: "tmpl_reels_facts", config: { layoutStyle: "reels-facts", facts: [{ title: "Fakta satu", body: "Isi", source: "Uji", seconds: null }, { title: "Fakta dua", body: "Isi", source: "Uji", seconds: null }] } },
  { name: "reels-compare", templateId: "tmpl_reels_compare", config: { layoutStyle: "reels-compare", secondaryAssetId: "fixture-b", playbackMode: "together" } },
  { name: "song-lyrics", templateId: "tmpl_song_lyrics", config: { layoutStyle: "song-lyrics", songTitle: "Lagu", creditLine: "Musik: Uji", lyrics } },
  { name: "music-now-playing", templateId: "tmpl_music_now_playing", config: { layoutStyle: "music-now-playing", songTitle: "Lagu", creditLine: "Musik: Uji", lyrics } },
];
const CUT = { mediaTrimStart: 2, mediaTrimEnd: 5 };
const PORT = 3141;

test("every design cuts its video in the editor and keeps the cut", async () => {
  const root = resolve("apps/web"), dir = await mkdtemp(resolve(tmpdir(), "video-cut-browser-"));
  const video = resolve(dir, "fixture.mp4");
  const encoder = Bun.spawn(["ffmpeg", "-y", "-v", "error", "-f", "lavfi", "-i", "testsrc2=s=640x360:r=30:d=8", "-f", "lavfi", "-i", "sine=frequency=440:duration=8", "-c:v", "libx264", "-preset", "ultrafast", "-g", "15", "-pix_fmt", "yuv420p", "-c:a", "aac", video], { stdout: "ignore", stderr: "inherit" });
  expect(await encoder.exited).toBe(0);
  const song = resolve(dir, "song.mp3");
  expect(await Bun.spawn(["ffmpeg", "-y", "-v", "error", "-f", "lavfi", "-i", "sine=frequency=300:duration=5", song]).exited).toBe(0);
  const files = ["html", "ts", "vite.ts", "nav.ts", "stores.ts", "env.ts", "state.ts"].map((ext) => resolve(root, `video-cut-validation.${ext}`));
  // SvelteKit's own modules, as far as the editor reads them.
  await writeFile(files[3], "const none = async () => {}; export const goto = none, invalidate = none, invalidateAll = none, replaceState = () => {}, pushState = () => {}, beforeNavigate = () => {}, afterNavigate = () => {};");
  await writeFile(files[4], 'import { readable } from "svelte/store"; export const page = readable({ data: {}, url: new URL("http://localhost/"), params: {} }), navigating = readable(null), updated = readable(false);');
  await writeFile(files[5], 'export const dev = false, browser = true, building = false, version = "test";');
  await writeFile(files[6], 'export const page = { data: {}, url: new URL("http://localhost/"), params: {}, state: {} }, navigating = {}, updated = { current: false };');
  await writeFile(files[2], `import { defineConfig } from "vite"; import { svelte } from "@sveltejs/vite-plugin-svelte"; import tailwindcss from "@tailwindcss/vite"; export default defineConfig({publicDir:"static",plugins:[tailwindcss(),svelte({configFile:false})],resolve:{alias:{"$lib": ${JSON.stringify(resolve(root, "src/lib"))},"$app/navigation":${JSON.stringify(files[3])},"$app/stores":${JSON.stringify(files[4])},"$app/environment":${JSON.stringify(files[5])},"$app/state":${JSON.stringify(files[6])}}},server:{host:"127.0.0.1",port:${PORT},strictPort:true}});`);
  await writeFile(files[0], '<html><head><meta name="viewport" content="width=device-width,initial-scale=1"></head><body><div id="app"></div><script type="module" src="/video-cut-validation.ts"></script></body></html>');
  await writeFile(files[1], `
    import { mount } from 'svelte';
    import { writable } from 'svelte/store';
    import CanvaEditor from './src/lib/components/CanvaEditor.svelte';
    import './src/app.css';
    const designs = ${JSON.stringify(DESIGNS)};
    const params = new URLSearchParams(location.search), design = designs.find((d) => d.name === params.get('design'))!;
    if (params.has('dark')) document.documentElement.classList.add('dark');
    const saved = JSON.parse(localStorage.getItem('cut-' + design.name) || 'null');
    const config = saved || { headline: 'Judul uji', category: 'UJI', source: 'Uji', mediaAssetId: 'fixture', ...design.config, ...${JSON.stringify(CUT)} };
    mount(CanvaEditor, { target: document.getElementById('app')!, props: {
      content: { id: 'fixture', title: 'Uji potong' }, output: { id: 'fixture-output', type: 'video', templateId: design.templateId, config },
      assets: [{ id: 'fixture', contentId: 'fixture', storageKey: 'cut-fixture.mp4', type: 'video', width: 640, height: 360, duration: 8, originalFilename: 'uji.mp4' },
        { id: 'song', contentId: 'fixture', storageKey: 'song-fixture.mp3', type: 'audio', role: 'music', duration: 5, originalFilename: 'Lagu tema.mp3' },
        ...(design.name === 'reels-compare' ? [{ id: 'fixture-b', contentId: 'fixture', storageKey: 'cut-fixture.mp4?b', type: 'video', width: 640, height: 360, duration: 8, originalFilename: 'b.mp4' }] : [])],
      templates: designs.map((d) => ({ id: d.templateId, name: d.name, defaultConfig: {} })), captions: [],
      onSave: async (config: any) => { localStorage.setItem('cut-' + design.name, JSON.stringify(config)); }, onRender: async () => {},
    }, context: new Map([[Symbol.for('ngomten.workspace-brand'), writable(${JSON.stringify(MOKULTUR)})]]) });
  `);
  const server = Bun.spawn([process.execPath, "x", "vite", "--config", "video-cut-validation.vite.ts"], { cwd: root, stdout: "ignore", stderr: "ignore" });
  const browser = await chromium.launch({ headless: true, ...(process.env.CHROME_PATH ? { executablePath: process.env.CHROME_PATH } : {}), args: ["--no-sandbox"] });
  const errors: string[] = [];
  const shots = process.env.VIDEO_CUT_SHOTS;
  if (shots) await mkdir(shots, { recursive: true });
  try {
    const base = `http://127.0.0.1:${PORT}/video-cut-validation.html`;
    for (let attempt = 0; attempt < 80; attempt++) { try { if ((await fetch(base)).ok) break; } catch {} await Bun.sleep(500); }
    const context = await browser.newContext({ viewport: { width: 1440, height: 1000 } });
    const bytes = Buffer.from(await Bun.file(video).arrayBuffer());
    const songBytes = Buffer.from(await Bun.file(song).arrayBuffer());
    const joined: string[] = [];
    let asked = 0;
    await context.route("**/api/**", (route: any) => {
      const url = route.request().url();
      if (url.includes("waveform")) return route.fulfill({ contentType: "application/json", body: JSON.stringify({ step: 0.05, peaks: Array.from({ length: 160 }, (_, i) => (i % 10) / 10) }) });
      if (url.includes("/assets/join")) {
        if (route.request().method() === "POST") { joined.push(...JSON.parse(route.request().postData() || "{}").assetIds); return route.fulfill({ status: 202, contentType: "application/json", body: JSON.stringify({ status: "pending", jobId: "job_1" }) }); }
        return route.fulfill({ contentType: "application/json", body: JSON.stringify(++asked < 2 ? { status: "pending" } : { status: "completed", asset: { id: "ast_join", contentId: "fixture", storageKey: "cut-fixture.mp4?joined", type: "video", width: 640, height: 360, duration: 8, originalFilename: "Gabungan 2 video.mp4", metadata: { joined: [{ assetId: "fixture", start: 0 }, { assetId: "fixture", start: 6 }] } } }) });
      }
      if (url.includes("song-fixture.mp3")) {
        const part = parseByteRange(route.request().headers().range || null, songBytes.length);
        if (!part || part === "unsatisfiable") return route.fulfill({ status: 200, contentType: "audio/mpeg", body: songBytes, headers: { "Accept-Ranges": "bytes" } });
        return route.fulfill({ status: 206, contentType: "audio/mpeg", body: songBytes.subarray(part.start, part.end + 1), headers: { "Accept-Ranges": "bytes", "Content-Range": `bytes ${part.start}-${part.end}/${songBytes.length}` } });
      }
      if (!url.includes("cut-fixture.mp4")) return route.fulfill({ contentType: "application/json", body: "{}" });
      const range = parseByteRange(route.request().headers().range || null, bytes.length);
      if (!range || range === "unsatisfiable") return route.fulfill({ status: 200, contentType: "video/mp4", body: bytes, headers: { "Accept-Ranges": "bytes" } });
      return route.fulfill({ status: 206, contentType: "video/mp4", body: bytes.subarray(range.start, range.end + 1), headers: { "Accept-Ranges": "bytes", "Content-Range": `bytes ${range.start}-${range.end}/${bytes.length}` } });
    });
    for (const design of DESIGNS) {
      const page = await context.newPage();
      page.on("pageerror", (error: Error) => errors.push(`${design.name}: ${error.message}`));
      const where = (label: string) => ({ design: design.name, label });
      // The player whose clock the preview shows: the one with sound to offer (backdrops are muted copies on autoplay).
      const clock = () => page.evaluate(() => [...document.querySelectorAll<HTMLVideoElement>("video")].filter((v) => !v.autoplay && !v.closest(".cover-picker") && !v.getAttribute("aria-hidden")).map((v) => v.currentTime)[0]);
      const saved = () => page.evaluate((name: string) => JSON.parse(localStorage.getItem(`cut-${name}`) || "null"), design.name);
      const open = async () => {
        await page.goto(`${base}?design=${design.name}`);
        await page.getByTestId("timeline-video").first().waitFor({ state: "visible", timeout: 30_000 }).catch(async (error: Error) => { throw new Error(`${design.name}: ${error.message}\n${errors.join("\n")}\n${(await page.locator("body").innerText()).slice(0, 800)}`); });
        await page.waitForTimeout(400);
      };
      await open();
      expect({ ...where("kept part"), text: await page.getByTestId("timeline-video").innerText() }).toEqual({ ...where("kept part"), text: "Video · 0:03,0" });
      expect({ ...where("wave"), n: await page.getByTestId("timeline-wave").count() }).toEqual({ ...where("wave"), n: 1 });
      // The preview waits at the cut, and the clock counts the reel, not the source.
      const start = await clock();
      expect({ ...where("start"), ok: start >= 1.95 && start <= 2.1, start }).toMatchObject({ ...where("start"), ok: true });
      expect({ ...where("clock"), text: (await page.locator(".playback-bar__time").innerText()).split("·")[0].trim() }).toEqual({ ...where("clock"), text: "0:00,0 / 0:03,0" });
      // It loops inside the kept part.
      await page.getByRole("button", { name: "Putar Video" }).first().click();
      const seen: number[] = [];
      for (let i = 0; i < 20; i++) { await page.waitForTimeout(220); seen.push(await clock()); }
      expect({ ...where("loop"), inside: seen.every((t) => t >= 1.9 && t <= 5.35), looped: seen.some((t, i) => i > 0 && t < seen[i - 1] - 1), seen: seen.map((t) => Math.round(t * 10) / 10) }).toMatchObject({ ...where("loop"), inside: true, looped: true });
      await page.getByRole("button", { name: "Pause" }).first().click();
      if (shots) await page.screenshot({ path: resolve(shots, `${design.name}.png`) });
      // Drag the end one second to the left: 5 → 4, saved.
      const end = (await page.getByTestId("timeline-video-end").boundingBox())!, box = (await page.getByTestId("timeline-video").boundingBox())!;
      const perSecond = box.width / 3, x = end.x + end.width / 2, y = end.y + end.height / 2;
      await page.mouse.move(x, y);
      await page.mouse.down();
      await page.mouse.move(x - perSecond / 2, y, { steps: 4 });
      await page.mouse.move(x - perSecond, y, { steps: 4 });
      await page.mouse.up();
      await page.waitForFunction((name: string) => JSON.parse(localStorage.getItem(`cut-${name}`) || "null")?.mediaTrimEnd === 4, design.name, { timeout: 8_000 }).catch(async () => { throw new Error(`${design.name}: end not saved: ${JSON.stringify({ end: (await saved())?.mediaTrimEnd })}`); });
      // The panel says the same, and a new visit still has the cut after another change is saved.
      await open();
      expect({ ...where("after reload"), text: await page.getByTestId("timeline-video").innerText() }).toEqual({ ...where("after reload"), text: "Video · 0:02,0" });
      expect({ ...where("panel"), text: await page.getByTestId("trim-result").textContent() }).toEqual({ ...where("panel"), text: "Hasil 2,0 dtk" });
      await page.evaluate(() => (document.querySelector('[data-testid="trim-start"]') as HTMLInputElement).dispatchEvent(new Event("focus")));
      await page.locator('[data-testid="trim-start"]').evaluate((el: HTMLInputElement) => { el.value = "2.5"; el.dispatchEvent(new Event("change", { bubbles: true })); });
      await page.waitForFunction((name: string) => { const c = JSON.parse(localStorage.getItem(`cut-${name}`) || "null"); return c?.mediaTrimStart === 2.5 && c?.mediaTrimEnd === 4; }, design.name, { timeout: 8_000 });
      // Belah klip: back to the whole video, split at 3 and 5, drop the middle; it plays 0–3 then 5–8.
      await page.evaluate(() => (document.querySelector('[data-testid="trim-reset"]') as HTMLButtonElement).click());
      const at = async (seconds: number) => { await page.locator(".playback-bar__range input").evaluate((el: HTMLInputElement, value: number) => { el.value = String(value); el.dispatchEvent(new Event("input", { bubbles: true })); }, seconds); await page.waitForTimeout(250); };
      const pieces = async () => (await saved())?.mediaPieces?.map((p: any) => [p.start, p.end]) ?? null;
      const settles = async (label: string, wanted: unknown) => { for (let i = 0; i < 40 && JSON.stringify(await pieces()) !== JSON.stringify(wanted); i++) await page.waitForTimeout(150); expect({ ...where(label), pieces: await pieces() }).toEqual({ ...where(label), pieces: wanted }); };
      await at(3);
      await page.getByTestId("timeline-split").click();
      await settles("split", [[0, 3], [3, 8]]);
      await at(5);
      await page.keyboard.press("s");
      await settles("split with S", [[0, 3], [3, 5], [5, 8]]);
      await page.getByTestId("timeline-video").nth(1).click({ position: { x: 20, y: 8 } });
      await page.getByTestId("timeline-drop").click();
      await settles("dropped", [[0, 3], [5, 8]]);
      expect({ ...where("length"), text: await page.locator(".playback-bar__time").innerText() }).toMatchObject({ text: expect.stringContaining("/ 0:06,0") });
      await at(2.4);
      await page.getByRole("button", { name: "Putar Video" }).first().click();
      const played: number[] = [];
      for (let i = 0; i < 26; i++) { await page.waitForTimeout(80); played.push(await clock()); }
      await page.getByRole("button", { name: "Pause" }).first().click();
      expect({ ...where("over the gap"), dropped: played.filter((t) => t > 3.2 && t < 4.9), after: played.some((t) => t >= 5), played: played.map((t) => Math.round(t * 100) / 100) }).toMatchObject({ ...where("over the gap"), dropped: [], after: true });
      // The other order, from the panel; reopening keeps it.
      await page.evaluate(() => (document.querySelector('[data-testid="piece-list"] li:nth-child(2) button[title="Lebih awal"]') as HTMLButtonElement).click());
      await settles("reordered", [[5, 8], [0, 3]]);
      if (shots) await page.screenshot({ path: resolve(shots, `${design.name}-pieces.png`) });
      await open();
      expect({ ...where("pieces after reload"), n: await page.getByTestId("timeline-video").count(), start: Math.round(await clock()) }).toEqual({ ...where("pieces after reload"), n: 2, start: 5 });
      if (shots) for (const [name, width, height, dark] of [["phone", 375, 800, false], ["tablet-dark", 768, 1000, true]] as const) {
        await page.setViewportSize({ width, height });
        await page.goto(`${base}?design=${design.name}${dark ? "&dark" : ""}`);
        await page.getByTestId("reels-timeline").waitFor({ state: "visible" });
        await page.waitForTimeout(500);
        expect({ ...where(`${name} overflow`), ok: await page.evaluate(() => document.documentElement.scrollWidth <= window.innerWidth) }).toEqual({ ...where(`${name} overflow`), ok: true });
        await page.screenshot({ path: resolve(shots, `${design.name}-${name}.png`) });
      }
      await page.close();
    }
    // Gabung video, from a reel cut to 2–5 of its video: the new video goes on after that cut.
    const page = await context.newPage();
    page.on("pageerror", (error: Error) => errors.push(`gabung: ${error.message}`));
    await page.addInitScript(() => localStorage.removeItem("cut-classic-white"));
    await page.goto(`${base}?design=classic-white`);
    await page.getByTestId("timeline-video").first().waitFor({ state: "visible" });
    await page.locator(".studio-rail").getByRole("button", { name: "Gambar" }).first().click();
    await page.getByRole("button", { name: "Gabung video" }).click();
    const dialog = page.getByRole("dialog");
    await dialog.waitFor();
    expect(await dialog.getByRole("button", { name: "Gabungkan" }).isDisabled()).toBe(true);
    await dialog.getByRole("button", { name: "uji.mp4" }).last().click();
    expect(await dialog.getByTestId("join-total").innerText()).toBe("Total 0:16,0");
    if (shots) {
      await page.waitForTimeout(300);
      await page.screenshot({ path: resolve(shots, "join.png") });
      await page.setViewportSize({ width: 375, height: 760 });
      await page.waitForTimeout(300);
      await page.screenshot({ path: resolve(shots, "join-phone.png") });
      await page.setViewportSize({ width: 1440, height: 1000 });
    }
    await dialog.getByRole("button", { name: "Gabungkan" }).click();
    await dialog.waitFor({ state: "hidden", timeout: 10_000 });
    await page.waitForFunction(() => JSON.parse(localStorage.getItem("cut-classic-white") || "null")?.mediaAssetId === "ast_join", undefined, { timeout: 8_000 });
    expect(joined).toEqual(["fixture", "fixture"]);
    expect(await page.evaluate(() => JSON.parse(localStorage.getItem("cut-classic-white")!).mediaPieces)).toEqual([{ start: 2, end: 5 }, { start: 6, end: 8 }]);
    expect(await page.getByTestId("timeline-video").count()).toBe(2);

    // Audio: half volume, music from its second 1, quieter where the video sounds; all of it saved.
    await page.addInitScript(() => localStorage.removeItem("cut-reels-card"));
    await page.goto(`${base}?design=reels-card`);
    await page.getByTestId("timeline-video").first().waitFor({ state: "visible" });
    await page.locator(".studio-rail").getByRole("button", { name: "Audio" }).first().click();
    await page.getByTestId("audio-volume").evaluate((el: HTMLInputElement) => { el.value = "50"; el.dispatchEvent(new Event("input", { bubbles: true })); });
    await page.getByRole("button", { name: /Lagu tema/ }).first().click();
    await page.getByTestId("music-start").evaluate((el: HTMLInputElement) => { el.value = "1"; el.dispatchEvent(new Event("change", { bubbles: true })); });
    await page.waitForFunction(() => { const a = JSON.parse(localStorage.getItem("cut-reels-card") || "null")?.audio; return a?.volume === 50 && a?.music?.start === 1; }, undefined, { timeout: 8_000 });
    expect(await page.evaluate(() => JSON.parse(localStorage.getItem("cut-reels-card")!).audio)).toEqual({ volume: 50, muted: false, fadeIn: 0, fadeOut: 0, music: { assetId: "song", volume: 30, start: 1, loop: true, duck: true, fadeIn: 0.5, fadeOut: 1.5 } });
    expect(await page.getByTestId("timeline-music").innerText()).toBe("Lagu tema.mp3");
    if (shots) {
      await page.screenshot({ path: resolve(shots, "audio.png") });
      await page.setViewportSize({ width: 375, height: 800 });
      await page.waitForTimeout(300);
      await page.locator(".studio-bottombar").getByRole("button", { name: "Semua" }).click();
      await page.locator(".studio-all").getByRole("button", { name: "Audio" }).first().click();
      await page.waitForTimeout(400);
      await page.screenshot({ path: resolve(shots, "audio-phone.png") });
      await page.setViewportSize({ width: 1440, height: 1000 });
    }
    await page.getByRole("button", { name: "Putar Video" }).first().click();
    await page.waitForTimeout(1300);
    const heard = await page.evaluate(() => {
      const music = document.querySelector<HTMLAudioElement>('[data-testid="reel-music"]')!, film = [...document.querySelectorAll<HTMLVideoElement>("video")].find((v) => !v.paused)!;
      return { playing: !music.paused, music: music.volume, film: film.volume, apart: Math.abs(music.currentTime - 1 - (film.currentTime - 2)) };
    });
    expect(heard).toMatchObject({ playing: true, film: 0.5 });
    // The fixture's wave is loud nearly everywhere: 30% times the step back.
    expect(heard.music).toBeGreaterThan(0.05);
    expect(heard.music).toBeLessThanOrEqual(0.3);
    expect(heard.apart).toBeLessThan(0.6);
    await page.getByRole("button", { name: "Pause" }).first().click();
    await page.waitForTimeout(200);
    expect(await page.evaluate(() => document.querySelector<HTMLAudioElement>('[data-testid="reel-music"]')!.paused)).toBe(true);
    expect(errors).toEqual([]);
  } finally {
    await browser.close();
    server.kill();
    await Promise.all(files.map((file) => unlink(file).catch(() => {})));
    await rm(dir, { recursive: true, force: true });
  }
}, 600_000);
