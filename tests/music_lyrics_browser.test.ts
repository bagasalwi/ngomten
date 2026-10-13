import { expect, test } from "bun:test";
import { createRequire } from "node:module";
import { writeFile, unlink, mkdir, mkdtemp } from "node:fs/promises";
import { tmpdir } from "node:os";
import { resolve } from "node:path";
import { MOKULTUR } from "./helpers/mokultur-brand";
const { chromium } = createRequire(new URL("../apps/web/package.json", import.meta.url))("playwright");

const PORT = 3012;
const lines = [
  { start: 0.5, end: 3, text: "「さよなら」だけだった", romanized: "\"Sayonara\" dake datta", translation: "Hanya \"selamat tinggal\"" },
  { start: 3, end: 6, text: "その一言で全てが分かった", romanized: "Sono hitokoto de subete ga wakatta", translation: "Dengan satu kata itu aku mengerti segalanya" },
  { start: 6, end: 8, text: "日が沈み出した空と君の姿" },
];

test("Mokultur Music editor: auto lyrics search, panel edits, credit guard and a preview synced to playback", async () => {
  const root = resolve("apps/web");
  const shots = process.env.MUSIC_SCREENSHOTS || await mkdtemp(resolve(tmpdir(), "music-browser-"));
  await mkdir(shots, { recursive: true });
  const htmlPath = resolve(root, "music-validation.html");
  const scriptPath = resolve(root, "music-validation.ts");
  const vitePath = resolve(root, "music-validation.vite.ts");
  await writeFile(vitePath, `import { defineConfig } from "vite"; import { svelte } from "@sveltejs/vite-plugin-svelte"; export default defineConfig({publicDir:"static",plugins:[svelte({configFile:false})],resolve:{alias:{"$lib": ${JSON.stringify(resolve(root, "src/lib"))}}},server:{host:"127.0.0.1",port:${PORT},strictPort:true}});`);
  await writeFile(htmlPath, '<html><head><meta name="viewport" content="width=device-width,initial-scale=1"></head><body><div id="app"></div><script type="module" src="/music-validation.ts"></script></body></html>');
  await writeFile(scriptPath, `
    import { mount } from 'svelte';
    import { writable } from 'svelte/store';
    import CanvaEditor from './src/lib/components/CanvaEditor.svelte';
    import './src/app.css';
    const config = JSON.parse(localStorage.getItem('music-config') || 'null') || { layoutStyle: 'mokultur-music-lyrics', mediaAssetId: 'fixture' };
    (window as any).editor = mount(CanvaEditor, { target: document.getElementById('app')!, props: {
      content: { id: 'fixture', title: 'YOASOBI「夜に駆ける」' }, output: { id: 'fixture-output', type: 'video', templateId: 'tmpl_mokultur_music_lyrics', config },
      assets: [{ id: 'fixture', storageKey: 'music-fixture.png', type: 'image', width: 1920, height: 1080 }], captions: [],
      templates: [{ id: 'tmpl_mokultur_music_lyrics', name: 'Mokultur Music', defaultConfig: {} }],
      onSave: async (config: any, templateId: string) => { localStorage.setItem('music-config', JSON.stringify(config)); (window as any).savedTemplate = templateId; },
      onRender: async () => { (window as any).renderRequested = true; },
    }, context: new Map([[Symbol.for('mokusocial.workspace-brand'), writable(${JSON.stringify(MOKULTUR)})]]) });
  `);
  const server = Bun.spawn([process.execPath, "x", "vite", "--config", "music-validation.vite.ts", "--port", String(PORT)], { cwd: root, stdout: "ignore", stderr: "ignore" });
  const browser = await chromium.launch({ headless: true, ...(process.env.CHROME_PATH ? { executablePath: process.env.CHROME_PATH } : {}), args: ["--no-sandbox"] });
  try {
    for (let attempt = 0; attempt < 60; attempt++) {
      try { if ((await fetch(`http://127.0.0.1:${PORT}/music-validation.html`)).ok) break; } catch {}
      await Bun.sleep(500);
    }
    const context = await browser.newContext({ viewport: { width: 1440, height: 1100 } });
    await context.route("**/api/storage/music-fixture.png", route => route.fulfill({ contentType: "image/svg+xml", body: '<svg xmlns="http://www.w3.org/2000/svg" width="1920" height="1080"><rect width="1920" height="1080" fill="#7c3aed"/><circle cx="960" cy="540" r="300" fill="#f97316"/></svg>' }));
    const requests: any[] = [];
    let polls = 0;
    await context.route("**/api/outputs/fixture-output/lyrics", async route => {
      if (route.request().method() === "POST") {
        requests.push(JSON.parse(route.request().postData() || "{}"));
        return route.fulfill({ status: 202, contentType: "application/json", body: JSON.stringify({ jobId: "job_1", lyrics: { status: "pending", requestId: "r1", lines: [], updatedAt: "2026-10-12T10:00:00.000Z" } }) });
      }
      polls++;
      const done = { status: "ready", requestId: "r1", lines, updatedAt: "2026-10-12T10:00:09.000Z", alignment: "low_confidence", confidence: 0.38,
        song: { title: "夜に駆ける", artist: "YOASOBI", album: "THE BOOK", credit: "© Sony Music Entertainment (Japan) Inc.", lyricsSource: "LRCLIB", clipOffsetSeconds: 29.1 } };
      return route.fulfill({ contentType: "application/json", body: JSON.stringify({ lyrics: done }) });
    });
    const page = await context.newPage();
    const errors: string[] = [];
    page.on("pageerror", error => { errors.push(error.message); console.log("Browser error:", error.message); });
    await page.goto(`http://127.0.0.1:${PORT}/music-validation.html`);
    const frame = page.frameLocator('iframe[title="Preview Music"]');

    // First open: lyrics are searched automatically, then the poll fills song, credit and lines.
    await page.getByRole("heading", { name: "Lagu", exact: true }).waitFor({ timeout: 20000 });
    await page.waitForFunction(() => JSON.parse(localStorage.getItem('music-config') || '{}').lyrics?.lines?.length === 3, undefined, { timeout: 15000 });
    expect(requests[0]).toEqual({});
    expect(polls).toBeGreaterThan(0);
    expect(await page.getByLabel("Judul lagu").inputValue()).toBe("夜に駆ける");
    expect(await page.getByLabel("Baris kredit (wajib)").inputValue()).toBe("© Sony Music Entertainment (Japan) Inc. · Lirik: LRCLIB");
    await page.getByText("Sinkron lirik kurang yakin (38%)").waitFor();
    await page.getByText("Tampilkan lirik sesuai durasi klip dan cantumkan sumber.").waitFor();
    expect(await page.evaluate(() => (window as any).savedTemplate)).toBe("tmpl_mokultur_music_lyrics");
    await frame.locator("#music-card").waitFor({ state: "visible" });
    expect(await frame.locator("#music-title").innerText()).toBe("夜に駆ける");

    // Preview follows the playhead: seek to line 2 from the list.
    const layer = page.locator(".music-lyrics-layer");
    await page.getByRole("button", { name: "Putar dari baris 2" }).click();
    await page.waitForFunction(() => document.querySelector('.music-lyrics-layer')?.textContent?.includes('その一言で'));
    expect(await layer.innerText()).toContain("Sono hitokoto de subete ga wakatta");
    expect(await layer.innerText()).toContain("Dengan satu kata itu aku mengerti segalanya");
    await page.screenshot({ path: resolve(shots, "music-editor-desktop.png"), fullPage: true });
    await page.getByLabel("Posisi playback").fill("1");
    await page.waitForFunction(() => document.querySelector('.music-lyrics-layer')?.textContent?.includes('さよなら'));

    // Global offset nudge and toggles are saved with the output.
    await page.getByRole("button", { name: "Lirik 0,5 detik lebih lambat" }).click();
    await page.getByRole("button", { name: "Lirik 0,1 detik lebih awal" }).click();
    await page.waitForFunction(() => JSON.parse(localStorage.getItem('music-config') || '{}').lyricsOffsetSeconds === 0.4);
    await page.getByLabel("Terjemahan", { exact: true }).uncheck();
    await page.waitForFunction(() => JSON.parse(localStorage.getItem('music-config') || '{}').lyricsShowTranslation === false);

    // Edit a line by hand.
    await page.getByLabel("Teks baris 3").fill("日が沈み出した空と君の姿!");
    await page.getByLabel("Teks baris 3").press("Tab");
    await page.waitForFunction(() => { const c = JSON.parse(localStorage.getItem('music-config') || '{}'); return c.lyrics.edited === true && c.lyrics.lines[2].text.endsWith('!'); });

    // The credit line is required for rendering.
    await page.getByLabel("Baris kredit (wajib)").fill("");
    await page.getByText("Video tidak bisa dirender tanpa kredit.").waitFor();
    await page.evaluate(() => (window as any).editor.renderSavedOutput());
    await page.getByText("Isi baris kredit/sumber lagu sebelum render.").first().waitFor();
    expect(await page.evaluate(() => (window as any).renderRequested)).toBeUndefined();
    await page.getByRole("button", { name: /Saran: © Sony Music/ }).click();
    await page.evaluate(() => (window as any).editor.renderSavedOutput());
    await page.waitForFunction(() => (window as any).renderRequested === true);

    // "Cari lirik" sends the editor's song as a manual override.
    await page.getByRole("button", { name: "Cari lirik" }).click();
    await page.waitForFunction(() => JSON.parse(localStorage.getItem('music-config') || '{}').lyrics?.status === 'pending');
    expect(requests.at(-1)).toEqual({ title: "夜に駆ける", artist: "YOASOBI" });
    await page.waitForFunction(() => JSON.parse(localStorage.getItem('music-config') || '{}').lyrics?.status === 'ready', undefined, { timeout: 15000 });

    // Style controls live in Media & Gaya.
    const mediaTab = page.getByRole("tab", { name: "Media & Gaya", exact: true });
    if (await mediaTab.count()) await mediaTab.click();
    await page.getByLabel("Ukuran lirik (px)").fill("72");
    await page.waitForFunction(() => JSON.parse(localStorage.getItem('music-config') || '{}').lyricsFontSize === 72);

    for (const [name, width, height] of [["mobile", 375, 812], ["desktop-final", 1440, 1100]] as const) {
      await page.setViewportSize({ width, height });
      await page.waitForTimeout(300);
      expect(await page.evaluate(() => document.documentElement.scrollWidth <= window.innerWidth)).toBe(true);
      await page.screenshot({ path: resolve(shots, `music-editor-${name}.png`), fullPage: true });
    }
    expect(errors).toEqual([]);
    console.log(`Music editor screenshots: ${shots}`);
  } finally {
    await browser.close();
    server.kill();
    await Promise.all([htmlPath, scriptPath, vitePath].map(file => unlink(file).catch(() => {})));
  }
}, 120000);
