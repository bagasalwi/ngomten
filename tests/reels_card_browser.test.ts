import { expect, test } from "bun:test";
import { parseByteRange } from "../apps/web/src/lib/http-range";
import { MOKULTUR } from "./helpers/mokultur-brand";
import { createRequire } from "node:module";
import { writeFile, unlink, mkdir, mkdtemp } from "node:fs/promises";
import { tmpdir } from "node:os";
import { resolve } from "node:path";
import { installTaskReveal, openTask, closeTaskSheet } from "./helpers/studio-tasks";
import { viteAliases } from "./helpers/vite-aliases";
const { chromium } = createRequire(new URL("../apps/web/package.json", import.meta.url))("playwright");

// Tasks replace the old Teks / Media & Gaya tabs: a control opens its own task (installTaskReveal).
const openPanel = async (_page: any, _name: string) => {};
test("Reels editor persists customization and scrubs the card independently of the logo", async () => {
  const root = resolve("apps/web");
  const mediaDir = await mkdtemp(resolve(tmpdir(), "reels-browser-"));
  const videoPath = resolve(mediaDir, "fixture.mp4");
  const encoder = Bun.spawn(["ffmpeg", "-y", "-f", "lavfi", "-i", "color=c=0x224466:s=320x568:r=30:d=8", "-c:v", "libx264", "-preset", "ultrafast", "-pix_fmt", "yuv420p", videoPath], {stdout:"ignore",stderr:"ignore"});
  expect(await encoder.exited).toBe(0);
  const htmlPath = resolve(root, "reels-validation.html");
  const scriptPath = resolve(root, "reels-validation.ts");
  const vitePath = resolve(root, "reels-validation.vite.ts");
  await writeFile(vitePath, `import { defineConfig } from "vite"; import { svelte } from "@sveltejs/vite-plugin-svelte"; import tailwindcss from "@tailwindcss/vite"; export default defineConfig({publicDir:"static",plugins:[tailwindcss(),svelte({configFile:false})],resolve:{alias:${JSON.stringify(viteAliases(root))}},server:{host:"127.0.0.1",port:3137,strictPort:true}});`);
  await writeFile(htmlPath, '<html><head><meta name="viewport" content="width=device-width,initial-scale=1"></head><body><div id="app"></div><script type="module" src="/reels-validation.ts"></script></body></html>');
  await writeFile(scriptPath, `
    import { mount } from 'svelte';
    import { writable } from 'svelte/store';
    import CanvaEditor from './src/lib/components/CanvaEditor.svelte';
    import './src/app.css';
    const config = JSON.parse(localStorage.getItem('reels-config') || 'null') || { layoutStyle: 'reels-card', headline: 'Colorcode comeback di\\nConstant Change tour! **Merra tetap menjadi pilihan warga wong kalahan** ❤️😭', category: 'Know Your Culture, Music', source: '© COLORCODE - MERRA / CONSTANT CHANGE TOUR', mediaAssetId: 'fixture' };
    const editor = mount(CanvaEditor, { target: document.getElementById('app')!, props: {
      content: { id: 'fixture', title: 'Reels fixture' }, output: { id: 'fixture-output', type: 'video', templateId: 'tmpl_reels_card', config },
      assets: [{ id: 'fixture', storageKey: localStorage.getItem('use-video') ? 'reels-fixture.mp4' : 'reels-fixture.png', type: localStorage.getItem('use-video') ? 'video' : 'image', width: 1080, height: 1920 }], captions: [],
      templates: [{ id: 'tmpl_reels_card', name: 'Mokultur Reels Card', defaultConfig: {} }, { id: 'tmpl_classic_white_reels', name: 'Mokultur Classic White', defaultConfig: {} }],
      onSave: async (config: any, templateId: string) => { localStorage.setItem('reels-config', JSON.stringify(config)); (window as any).savedTemplate = templateId; },
      onRender: async () => { (window as any).renderRequested = true; },
    }, context: new Map([[Symbol.for('ngomten.workspace-brand'), writable(${JSON.stringify(MOKULTUR)})]]) });
  `);
  const server = Bun.spawn(["bun", "x", "vite", "--config", "reels-validation.vite.ts", "--port", "3137"], { cwd: root, stdout: "ignore", stderr: "ignore" });
  const browser = await chromium.launch({ headless: true, ...(process.env.CHROME_PATH ? { executablePath: process.env.CHROME_PATH } : {}), args: ["--no-sandbox"] });
  try {
    for (let attempt = 0; attempt < 60; attempt++) {
      try { if ((await fetch("http://localhost:3137/reels-validation.html")).ok) break; } catch {}
      await Bun.sleep(500);
    }
    const context = await browser.newContext({ viewport: { width: 1440, height: 1100 } });
    await context.route("**/api/storage/reels-fixture.png", route => route.fulfill({ contentType: "image/svg+xml", body: '<svg xmlns="http://www.w3.org/2000/svg" width="1080" height="1920"><rect width="1080" height="1920" fill="#224466"/></svg>' }));
    const videoBytes = Buffer.from(await Bun.file(videoPath).arrayBuffer());
    await context.route("**/api/storage/reels-fixture.mp4", route => {
      const range = parseByteRange(route.request().headers().range || null, videoBytes.length);
      if (range === 'unsatisfiable') return route.fulfill({status:416});
      const bytes = range ? videoBytes.subarray(range.start, range.end + 1) : videoBytes;
      return route.fulfill({ status:range ? 206 : 200, contentType:'video/mp4', body:bytes, headers:{'Accept-Ranges':'bytes','Content-Length':String(bytes.length), ...(range ? {'Content-Range':`bytes ${range.start}-${range.end}/${videoBytes.length}`} : {})} });
    });
    const page = await context.newPage();
    installTaskReveal(page);
    const errors: string[] = [];
    page.on("pageerror", error => { errors.push(error.message); console.log("Browser error:", error.message); });
    page.on("console", message => { if (message.type() === "error") console.log("Browser console:", message.text()); });
    await page.goto("http://localhost:3137/reels-validation.html");
    const frame = page.frameLocator('iframe[title="Preview Reels Card"]');
    await frame.locator("#reels-card").waitFor({ state: "visible", timeout: 15000 }).catch(async error => { console.log((await page.locator("body").innerText()).slice(0, 1500)); throw error; });
    await page.waitForFunction(() => document.querySelector('iframe')?.contentDocument?.fonts.check('400 64px Inter'));
    expect(await frame.locator("#reels-logo").isVisible()).toBe(true);
    await page.getByLabel("Posisi playback").fill("5");
    await frame.locator("#reels-card").waitFor({ state: "hidden", timeout: 5000 }).catch(async error => {
      console.log("Playback state", await page.evaluate(() => ({ time: document.querySelector('video')?.currentTime, duration: document.querySelector('video')?.duration, output: document.querySelector('output')?.textContent, config: localStorage.getItem('reels-config') })));
      throw error;
    });
    expect(await frame.locator("#reels-logo").isVisible()).toBe(true);
    await page.getByRole("button", { name: "Lihat kartu", exact: true }).click();
    await frame.locator("#reels-card").waitFor({ state: "visible" });
    // Timing, media and card style live together in Media & Gaya.
    await openPanel(page, 'Media & Gaya');
    // A new card stands above the strip the apps cover: nothing warns. Lower, it does, and its button raises the card.
    const covered = page.getByText("Bagian bawah kartu tertutup di Instagram/TikTok.");
    const cardBottom = () => frame.locator("#reels-card").evaluate(el => (el as HTMLElement).style.bottom);
    expect([await covered.count(), await cardBottom()]).toEqual([0, "420px"]);
    await page.getByLabel("Jarak bawah (px)", { exact: true }).fill("245");
    await covered.waitFor({ state: "attached" });
    await page.getByRole("button", { name: "Naikkan ke area aman" }).click();
    await covered.waitFor({ state: "detached" });
    expect(await cardBottom()).toBe("436px");
    const typeTime = async (name: string, value: string) => { await page.getByLabel(name, { exact: true }).fill(value); await page.getByLabel(name, { exact: true }).press("Enter"); };
    await typeTime("Mulai", "2");
    // Mulai–Selesai (time-window.ts): the end at 5 s is a length of 3 s.
    await typeTime("Selesai", "0:05");
    await page.waitForFunction(() => JSON.parse(localStorage.getItem('reels-config') || '{}').cardDurationSeconds === 3);
    await page.getByLabel("Warna kartu", { exact: true }).fill("#ffeecc");
    await page.getByLabel("Radius (px)", { exact: true }).first().fill("30");
    await page.waitForFunction(() => JSON.parse(localStorage.getItem('reels-config') || '{}').cardRadius === 30);
    await page.reload();
    await page.getByRole("button", { name: "Lihat kartu", exact: true }).click();
    await frame.locator("#reels-card").waitFor({ state: "visible" });
    await openPanel(page, 'Media & Gaya');
    expect(await page.getByLabel("Mulai", { exact: true }).inputValue()).toBe("0:02,0");
    expect(await page.getByLabel("Selesai", { exact: true }).inputValue()).toBe("0:05,0");
    expect(await frame.locator("#reels-card").evaluate(el => getComputedStyle(el).backgroundColor)).toBe("rgb(255, 238, 204)");
    await page.getByLabel("Sampai akhir video", { exact: true }).check();
    await page.getByLabel("Posisi playback").fill("9");
    await frame.locator("#reels-card").waitFor({ state: "visible" });
    await mkdir("docs/validation/editor-workspace/reels", { recursive: true });
    for (const [name, width, height, dark] of [["desktop", 1440, 1100, false], ["mobile", 390, 844, false], ["mobile-dark", 390, 844, true]] as const) {
      await page.setViewportSize({ width, height });
      await page.evaluate(dark => document.documentElement.classList.toggle('dark', dark), dark);
      await page.waitForTimeout(200);
      expect(await page.evaluate(() => document.documentElement.scrollWidth <= window.innerWidth)).toBe(true);
      await page.evaluate(() => { window.scrollTo(0, 0); const panel = document.querySelector(".canva-preview-panel"); if (panel) panel.scrollTop = 0; });
      await page.screenshot({ path: `docs/validation/editor-workspace/reels/${name}.png`, fullPage: true });
    }
    // Repeat seeking, pause, replay and loop against a real HTML video clock.
    // The scrubber is a wide-screen control; phones keep the play buttons only.
    await page.setViewportSize({ width: 1440, height: 1100 });
    await page.evaluate(() => document.documentElement.classList.remove('dark'));
    await page.evaluate(() => { localStorage.setItem('use-video', '1'); localStorage.removeItem('reels-config'); });
    await page.reload();
    await page.waitForFunction(() => { const v = document.querySelector('video'); return v && v.readyState >= 2; });
    await page.getByLabel("Posisi playback").fill("5");
    await frame.locator("#reels-card").waitFor({ state: "hidden", timeout: 5000 }).catch(async error => {
      console.log("Playback state", await page.evaluate(() => ({ time: document.querySelector('video')?.currentTime, duration: document.querySelector('video')?.duration, output: document.querySelector('output')?.textContent, config: localStorage.getItem('reels-config') })));
      throw error;
    });
    expect(await frame.locator("#reels-logo").isVisible()).toBe(true);
    await page.getByLabel("Posisi playback").fill("7.9");
    await page.getByRole('button', {name:'Putar Video', exact:true}).click();
    await page.waitForFunction(() => { const v = document.querySelector('video'); return v && !v.paused && v.currentTime < 1; });
    await frame.locator("#reels-card").waitFor({ state: "visible" });
    await page.getByRole('button', {name:'Pause', exact:true}).click();
    const paused = await page.locator('video').evaluate(v => (v as HTMLVideoElement).currentTime);
    await page.waitForTimeout(200);
    expect(await page.locator('video').evaluate(v => (v as HTMLVideoElement).currentTime)).toBe(paused);
    // Check the entire panel, including playback controls, on shorter desktops.
    const panelMetrics = async () => page.locator('[data-preview-panel]').evaluate(el => {
      const rect = el.getBoundingClientRect();
      return { bottom: rect.bottom, overflow: el.scrollHeight - el.clientHeight, mode: getComputedStyle(el).overflowY };
    });
    for (const [width, height] of [[1440, 900], [1366, 768], [1280, 720], [1024, 600], [390, 844]]) {
      await page.setViewportSize({ width, height });
      await page.evaluate(() => window.scrollTo(0, 0));
      await page.waitForTimeout(200);
      const reels = await page.locator('.canva-preview-canvas').boundingBox();
      if (width >= 1024) {
        const metrics = await panelMetrics();
        // The editor is edge to edge: the stage ends at the window's bottom, no page gutter under it.
        expect(metrics.bottom).toBeLessThanOrEqual(height);
        expect(metrics.overflow).toBeLessThanOrEqual(1);
        expect(metrics.mode).not.toBe('auto');
      }
      await openTask(page, "Template");
      await page.getByRole('button').filter({hasText:'Mokultur Classic White'}).first().click();
      await page.waitForFunction(() => !document.querySelector('iframe[title="Preview Reels Card"]'));
      // Phones: the task sheet closes before the preview is measured again.
      await closeTaskSheet(page);
      await page.evaluate(() => window.scrollTo(0, 0));
      await page.waitForTimeout(200);
      const classic = await page.locator('.canva-preview-canvas').boundingBox();
      // The same 9:16 frame. Reels Card has more timeline rows under it than Classic White, so
      // where the height is what limits the preview it is fitted a little smaller, never larger.
      expect(reels!.width / reels!.height).toBeCloseTo(classic!.width / classic!.height, 2);
      expect(reels!.width).toBeLessThanOrEqual(classic!.width + 0.5);
      expect(reels!.width).toBeGreaterThanOrEqual(classic!.width * 0.75);
      if (width >= 1024) {
        const metrics = await panelMetrics();
        // The editor is edge to edge: the stage ends at the window's bottom, no page gutter under it.
        expect(metrics.bottom).toBeLessThanOrEqual(height);
        expect(metrics.overflow).toBeLessThanOrEqual(1);
        const media = await page.locator('[data-classic-media]').evaluate(el => ({ height: parseFloat((el as HTMLElement).style.height), width: parseFloat((el as HTMLElement).style.width) }));
        // Switching presets preserves the user's media scale (1 in this fixture).
        expect(media.width).toBe(1008 / 3);
        expect(media.height).toBe(570 / 3);
        await page.getByLabel('Posisi playback').fill('2');
        await page.waitForFunction(() => { const video = document.querySelector('[data-classic-media] video') as HTMLVideoElement; return video && Math.abs(video.currentTime - 2) < .1; });
        await page.getByRole('button', {name:'Awal video', exact:true}).click();
        if (width === 1280) await page.screenshot({ path:'docs/validation/editor-workspace/reels/classic-desktop.png', fullPage:true });
      }
      await openTask(page, "Template");
      await page.getByRole('button').filter({hasText:'Mokultur Reels Card'}).first().click();
      await frame.locator('#reels-card').waitFor({state:'visible'});
      if (width === 1280) {
        await page.evaluate(() => window.scrollTo(0, 0));
        await page.waitForTimeout(200);
        await page.screenshot({path:'docs/validation/editor-workspace/reels/reels-desktop-fit.png',fullPage:true});
        const originalHeight = (await page.locator('[data-preview-panel]').boundingBox())!.height;
        // The panel scrolls with the page (relative only anchors the status overlay).
        expect(['static', 'relative']).toContain(await page.locator('[data-preview-panel]').evaluate(el => getComputedStyle(el).position));
        await page.evaluate(() => window.scrollTo(0, 400));
        await page.waitForTimeout(200);
        expect((await panelMetrics()).bottom).toBeLessThanOrEqual(height - 14);
        expect((await page.locator('[data-preview-panel]').boundingBox())!.height).toBeCloseTo(originalHeight, 0);
      }
    }
    expect(errors).toEqual([]);
    await context.close();
  } finally {
    await browser.close(); server.kill();
    await Promise.all([unlink(htmlPath), unlink(scriptPath), unlink(vitePath)]);
  }
}, 90000);
