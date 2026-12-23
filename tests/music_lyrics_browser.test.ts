import { expect, test } from "bun:test";
import { createRequire } from "node:module";
import { writeFile, unlink, mkdir, mkdtemp } from "node:fs/promises";
import { tmpdir } from "node:os";
import { resolve } from "node:path";
import { MOKULTUR } from "./helpers/mokultur-brand";
import { installTaskReveal, openTask } from "./helpers/studio-tasks";
import { viteAliases } from "./helpers/vite-aliases";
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
  await writeFile(vitePath, `import { defineConfig } from "vite"; import { svelte } from "@sveltejs/vite-plugin-svelte"; import tailwindcss from "@tailwindcss/vite"; export default defineConfig({publicDir:"static",plugins:[tailwindcss(),svelte({configFile:false})],resolve:{alias:${JSON.stringify(viteAliases(root))}},server:{host:"127.0.0.1",port:${PORT},strictPort:true}});`);
  await writeFile(htmlPath, '<html><head><meta name="viewport" content="width=device-width,initial-scale=1"></head><body><div id="app"></div><script type="module" src="/music-validation.ts"></script></body></html>');
  await writeFile(scriptPath, `
    import { mount } from 'svelte';
    import { writable } from 'svelte/store';
    import CanvaEditor from './src/lib/components/CanvaEditor.svelte';
    import ConfirmHost from './src/lib/components/ConfirmHost.svelte';
    import './src/app.css';
    // The root layout mounts this once; "Generate lirik" over existing lines asks through it.
    mount(ConfirmHost, { target: document.body });
    const config = JSON.parse(localStorage.getItem('music-config') || 'null') || { layoutStyle: 'song-lyrics', mediaAssetId: 'fixture' };
    (window as any).editor = mount(CanvaEditor, { target: document.getElementById('app')!, props: {
      content: { id: 'fixture', title: 'YOASOBI「夜に駆ける」' }, output: { id: 'fixture-output', type: 'video', templateId: 'tmpl_song_lyrics', config },
      assets: [{ id: 'fixture', storageKey: 'music-fixture.png', type: 'image', width: 1920, height: 1080 }], captions: [],
      templates: [{ id: 'tmpl_song_lyrics', name: 'Mokultur Music', defaultConfig: {} }],
      onSave: async (config: any, templateId: string) => { localStorage.setItem('music-config', JSON.stringify(config)); (window as any).savedTemplate = templateId; },
      onRender: async () => { (window as any).renderRequested = true; },
    // The content page gives the editor its header, where its messages are.
    }, context: new Map<any, any>([[Symbol.for('ngomten.workspace-brand'), writable(${JSON.stringify(MOKULTUR)})], ['editor-chrome', writable({ title: 'Uji', subtitle: '', backHref: '/content', onCaption: null, items: [] })]]) });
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
    let romajiRequests = 0;
    await context.route("**/api/outputs/fixture-output/lyrics/romaji", async route => {
      romajiRequests++;
      const texts = JSON.parse(route.request().postData() || "{}").lines as string[];
      // What the local romanizer answers for these lines (romanizeJapaneseParts).
      const known: Record<string, { romanized: string; parts: { text: string; romanized: string }[] }> = {
        "「さよなら」だけだった": { romanized: "\"Sayonara\" dake datta", parts: [{ text: "「さよなら」", romanized: "\"Sayonara\"" }, { text: "だけ", romanized: "dake" }, { text: "だった", romanized: "datta" }] },
        "その一言で全てが分かった": { romanized: "Sono hitokoto de subete ga wakatta", parts: [{ text: "その", romanized: "Sono" }, { text: "一言", romanized: "hitokoto" }, { text: "で", romanized: "de" }, { text: "全て", romanized: "subete" }, { text: "が", romanized: "ga" }, { text: "分かった", romanized: "wakatta" }] },
      };
      return route.fulfill({ contentType: "application/json", body: JSON.stringify({ romanized: texts.map(text => known[text]?.romanized ?? ""), parts: texts.map(text => known[text]?.parts ?? []), language: "ja" }) });
    });
    const fontRequests: string[] = [];
    await context.route("**/fonts/lyrics/**", async route => { fontRequests.push(route.request().url().split("/").pop()!); await route.continue(); });
    const page = await context.newPage();
    installTaskReveal(page);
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
    expect(await page.getByLabel("Sumber / kredit (wajib)").inputValue()).toBe("© Sony Music Entertainment (Japan) Inc. · Lirik: LRCLIB");
    await page.getByText("Sinkron lirik kurang yakin (38%)").waitFor();
    await page.getByText("Tampilkan lirik sesuai durasi klip dan cantumkan sumber.").waitFor();
    expect(await page.evaluate(() => (window as any).savedTemplate)).toBe("tmpl_song_lyrics");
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
    await page.waitForFunction(() => { const c = JSON.parse(localStorage.getItem('music-config') || '{}'); return c.lyrics?.edited === true && c.lyrics?.lines?.[2]?.text?.endsWith('!'); });

    // The credit line is required for rendering.
    await page.getByLabel("Sumber / kredit (wajib)").fill("");
    await page.getByText("Video tidak bisa dirender tanpa kredit.").waitFor();
    await page.evaluate(() => (window as any).editor.renderSavedOutput());
    await page.getByText("Isi baris kredit/sumber lagu sebelum render.").first().waitFor();
    expect(await page.evaluate(() => (window as any).renderRequested)).toBeUndefined();
    await page.getByRole("button", { name: /Saran: © Sony Music/ }).click();
    await page.evaluate(() => (window as any).editor.renderSavedOutput());
    await page.waitForFunction(() => (window as any).renderRequested === true);

    // "Generate lirik" sends the editor's song as a manual override; the hint says the title is for that.
    await page.getByText("Dipakai untuk Generate lirik. Isi judul resmi lagu saja, bukan judul berita.").waitFor();
    expect(await page.getByRole("button", { name: "Cari lirik" }).count()).toBe(0);
    await page.getByRole("button", { name: "Generate lirik" }).click();
    // Lines are already here (the first search filled them): replacing them asks first.
    await page.getByTestId("confirm-action").click();
    // The request itself (the saved "pending" can be replaced by "ready" at once when a poll timer of
    // the first search is still armed, so wait for the POST rather than for that state).
    for (let i = 0; i < 300 && requests.length < 2; i++) await Bun.sleep(50);
    expect(requests).toHaveLength(2);
    expect(requests.at(-1)).toEqual({ title: "夜に駆ける", artist: "YOASOBI" });
    await page.waitForFunction(() => JSON.parse(localStorage.getItem('music-config') || '{}').lyrics?.status === 'ready', undefined, { timeout: 15000 });

    // The card title is the card's big text; the song title stays for finding lyrics.
    await openTask(page, "Judul");
    await page.getByLabel("Judul di kartu (opsional)").fill("Lagu yang bikin merinding");
    await page.waitForFunction(() => JSON.parse(localStorage.getItem('music-config') || '{}').cardTitle === 'Lagu yang bikin merinding');
    await frame.locator("#music-title", { hasText: "Lagu yang bikin merinding" }).waitFor();
    expect(await page.getByLabel("Judul lagu").inputValue()).toBe("夜に駆ける");

    // Karaoke romaji: romaji made before it gets its word parts from the romanizer, then fills with the line.
    // A late "pending" from Generate lirik can still land after "ready"; the poll brings "ready" back.
    await page.waitForFunction(() => { const c = JSON.parse(localStorage.getItem('music-config') || '{}'); return c.lyrics?.status === 'ready' && c.lyrics?.lines?.length === 3; }, undefined, { timeout: 15000 });
    await openTask(page, "Lirik");
    await page.getByLabel("Karaoke romaji").check();
    await page.waitForFunction(() => { const c = JSON.parse(localStorage.getItem('music-config') || '{}'); return c.lyricsKaraokeRomanized === true && c.lyrics?.lines?.[0]?.romanizedParts?.length === 3; });
    expect(romajiRequests).toBe(1);
    await page.getByLabel("Posisi playback").fill("2");
    await page.waitForFunction(() => document.querySelector('.music-lyrics-layer')?.textContent?.includes('Sayonara'));
    const fills = await page.evaluate(() => {
      const rows = [...document.querySelectorAll('#music-lyrics > span > span')] as HTMLElement[];
      const state = (row: HTMLElement) => [...row.querySelectorAll(':scope > span')].map((piece) => piece.querySelector('[aria-hidden]') ? "sweep" : (piece as HTMLElement).style.color === "rgb(241, 255, 50)" ? "sung" : "unsung");
      const visible = (row: HTMLElement) => { const copy = row.cloneNode(true) as HTMLElement; copy.querySelectorAll('[aria-hidden]').forEach((el) => el.remove()); return copy.textContent; };
      return { main: state(rows[0]), romaji: state(rows[1]), romajiText: visible(rows[1]) };
    });
    // Both lines are split by the same romaji parts and morae: the same piece is being sung on each.
    expect(fills.romajiText).toBe("\"Sayonara\" dake datta");
    expect(fills.main.filter((state) => state === "sweep")).toHaveLength(1);
    expect(fills.romaji).toEqual(fills.main);
    await page.locator(".music-lyrics-layer").screenshot({ path: resolve(shots, "music-karaoke-romaji.png") });

    // Style controls live in Media & Gaya.
    const mediaTab = page.getByRole("tab", { name: "Media & Gaya", exact: true });
    if (await mediaTab.count()) await mediaTab.click();
    await page.getByRole("slider", { name: /^Ukuran lirik/ }).fill("72");
    await page.waitForFunction(() => JSON.parse(localStorage.getItem('music-config') || '{}').lyricsFontSize === 72);

    // Lyric font: only the chosen font is fetched, and the preview draws the lyrics in it.
    expect(fontRequests).toEqual([]);
    await page.getByLabel("Font lirik").selectOption("Noto Sans JP");
    await page.waitForFunction(() => JSON.parse(localStorage.getItem('music-config') || '{}').lyricsFontFamily === 'Noto Sans JP');
    await page.waitForFunction(() => document.fonts.check("700 40px 'Noto Sans JP'", "夜") && [...document.fonts].some((face) => face.family.replace(/['"]/g, "") === "Noto Sans JP" && face.status === "loaded"), undefined, { timeout: 20000 });
    expect(await page.locator("#music-lyrics").getAttribute("data-font")).toBe("Noto Sans JP");
    expect(await page.locator("#music-lyrics").evaluate((el) => getComputedStyle(el).fontFamily)).toContain("Noto Sans JP");
    await page.getByText("Sans serif bersih, huruf Jepang lengkap.").waitFor();
    expect(await page.locator(".lyrics-font__sample").getAttribute("data-font")).toBe("Noto Sans JP");
    expect([...new Set(fontRequests)].sort()).toEqual(["NotoSansJP-Bold.woff2", "NotoSansJP-Regular.woff2"]);
    await page.screenshot({ path: resolve(shots, "music-font-picker.png"), fullPage: true });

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
