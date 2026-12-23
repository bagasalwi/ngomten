import { expect, test } from "bun:test";
import { createRequire } from "node:module";
import { writeFile, unlink, mkdir, mkdtemp } from "node:fs/promises";
import { tmpdir } from "node:os";
import { resolve } from "node:path";
import { MUSIC_LAYOUTS } from "../packages/template-engine/src";
import { MOKULTUR } from "./helpers/mokultur-brand";
import { installTaskReveal, openTask } from "./helpers/studio-tasks";
import { viteAliases } from "./helpers/vite-aliases";
const { chromium } = createRequire(new URL("../apps/web/package.json", import.meta.url))("playwright");

/**
 * The five music layouts in the editor (CanvaEditor in Vite, saves in localStorage): Generate
 * lirik (the lyrics API, which runs LRCLIB and the AI on the server, is stubbed), switching
 * between the designs (song, credit and lyrics stay), each design's own texts, karaoke romaji,
 * a drag and a resize in the preview, and the saved config surviving a reload. Screenshots of
 * every design at 1440 px and 375 px go to MUSIC_LAYOUT_SCREENSHOTS.
 */
const PORT = 3016;
const lines = [
  { start: 0.2, end: 2.5, text: "ただ刷り込まれたビジョン", romanized: "Tada surikomareta bijon", translation: "Hanya visi yang ditanamkan" },
  { start: 2.5, end: 5, text: "この世界は非現実", romanized: "Kono sekai wa higenjitsu", translation: "Dunia ini tidak nyata" },
  { start: 5, end: 7, text: "無限遠点 価値観を今" },
];
const parts: Record<string, Array<{ text: string; romanized: string }>> = {
  "ただ刷り込まれたビジョン": [{ text: "ただ", romanized: "Tada" }, { text: "刷り込まれた", romanized: "surikomareta" }, { text: "ビジョン", romanized: "bijon" }],
  "この世界は非現実": [{ text: "この", romanized: "Kono" }, { text: "世界", romanized: "sekai" }, { text: "は", romanized: "wa" }, { text: "非現実", romanized: "higenjitsu" }],
};
const saved = () => JSON.parse(localStorage.getItem("ml-config") || "{}");
/** The lyric layer's text without the karaoke highlight copies. */
const lyricText = () => { const layer = document.querySelector(".ml-lyrics-layer"); if (!layer) return ""; const copy = layer.cloneNode(true) as HTMLElement; copy.querySelectorAll("[aria-hidden]").forEach((el) => el.remove()); return copy.textContent || ""; };

test("music layouts editor: choose each design, Generate lirik, edit texts, drag, resize, persist", async () => {
  const root = resolve("apps/web");
  const shots = process.env.MUSIC_LAYOUT_SCREENSHOTS || await mkdtemp(resolve(tmpdir(), "music-layouts-browser-"));
  await mkdir(shots, { recursive: true });
  const files = ["music-layouts.html", "music-layouts.ts", "music-layouts.vite.ts"].map((name) => resolve(root, name));
  await writeFile(files[2], `import { defineConfig } from "vite"; import { svelte } from "@sveltejs/vite-plugin-svelte"; import tailwindcss from "@tailwindcss/vite"; export default defineConfig({publicDir:"static",plugins:[tailwindcss(),svelte({configFile:false})],resolve:{alias:${JSON.stringify(viteAliases(root))}},server:{host:"127.0.0.1",port:${PORT},strictPort:true}});`);
  await writeFile(files[0], '<html><head><meta name="viewport" content="width=device-width,initial-scale=1"><link href="/fonts/google/app.css" rel="stylesheet"></head><body><div id="app"></div><script type="module" src="/music-layouts.ts"></script></body></html>');
  await writeFile(files[1], `
    import { mount } from 'svelte';
    import { writable } from 'svelte/store';
    import CanvaEditor from './src/lib/components/CanvaEditor.svelte';
    import ConfirmHost from './src/lib/components/ConfirmHost.svelte';
    import './src/app.css';
    const stored = JSON.parse(localStorage.getItem('ml-config') || 'null');
    const config = stored || { layoutStyle: 'music-now-playing', mediaAssetId: 'fixture' };
    const templateId = localStorage.getItem('ml-template') || 'tmpl_music_now_playing';
    mount(ConfirmHost, { target: document.body });
    (window as any).editor = mount(CanvaEditor, { target: document.getElementById('app')!, props: {
      content: { id: 'fixture', title: 'Kanako Itou - Fatima' }, output: { id: 'fixture-output', type: 'video', templateId, config },
      assets: [{ id: 'fixture', storageKey: 'music-fixture.svg', type: 'image', width: 1920, height: 1080 }], captions: [],
      templates: ${JSON.stringify([{ id: "tmpl_song_lyrics", name: "Mokultur Music", isActive: true, defaultConfig: {} }, ...MUSIC_LAYOUTS.map((l) => ({ id: l.id, name: l.name, isActive: true, defaultConfig: {} }))])},
      onSave: async (config: any, templateId: string) => { localStorage.setItem('ml-config', JSON.stringify(config)); localStorage.setItem('ml-template', templateId); },
      onRender: async () => { (window as any).renderRequested = true; },
    // The content page gives the editor its header, where its messages are.
    }, context: new Map<any, any>([[Symbol.for('ngomten.workspace-brand'), writable(${JSON.stringify(MOKULTUR)})], ['editor-chrome', writable({ title: 'Uji', subtitle: '', backHref: '/content', onCaption: null, items: [] })]]) });
  `);
  const server = Bun.spawn([process.execPath, "x", "vite", "--config", "music-layouts.vite.ts", "--port", String(PORT)], { cwd: root, stdout: "ignore", stderr: "ignore" });
  const browser = await chromium.launch({ headless: true, ...(process.env.CHROME_PATH ? { executablePath: process.env.CHROME_PATH } : {}), args: ["--no-sandbox"] });
  try {
    for (let attempt = 0; attempt < 60; attempt++) {
      try { if ((await fetch(`http://127.0.0.1:${PORT}/music-layouts.html`)).ok) break; } catch {}
      await Bun.sleep(500);
    }
    const context = await browser.newContext({ viewport: { width: 1440, height: 1100 } });
    await context.route("**/api/storage/music-fixture.svg", (route: any) => route.fulfill({ contentType: "image/svg+xml", body: '<svg xmlns="http://www.w3.org/2000/svg" width="1920" height="1080"><rect width="1920" height="1080" fill="#5b2a86"/><circle cx="1300" cy="380" r="200" fill="#ffd38a"/><rect y="700" width="1920" height="380" fill="#1b1033"/></svg>' }));
    // Generate lirik: the server job (LRCLIB + AI) is stubbed by its API: pending, then ready.
    const requests: any[] = [];
    await context.route("**/api/outputs/fixture-output/lyrics", async (route: any) => {
      if (route.request().method() === "POST") {
        requests.push(JSON.parse(route.request().postData() || "{}"));
        return route.fulfill({ status: 202, contentType: "application/json", body: JSON.stringify({ jobId: "job_1", lyrics: { status: "pending", requestId: `r${requests.length}`, lines: [], updatedAt: `2026-10-14T10:00:0${requests.length}.000Z` } }) });
      }
      const done = { status: "ready", requestId: `r${requests.length}`, lines, updatedAt: `2026-10-14T10:00:1${requests.length}.000Z`, alignment: "aligned", confidence: 0.92,
        song: { title: "Fatima", artist: "Kanako Itou", album: "Steins;Gate 0 OP", credit: "© 5pb. Records", lyricsSource: "LRCLIB", clipOffsetSeconds: 12 } };
      return route.fulfill({ contentType: "application/json", body: JSON.stringify({ lyrics: done }) });
    });
    await context.route("**/api/outputs/fixture-output/lyrics/romaji", async (route: any) => {
      const texts = JSON.parse(route.request().postData() || "{}").lines as string[];
      return route.fulfill({ contentType: "application/json", body: JSON.stringify({ romanized: texts.map((t) => lines.find((l) => l.text === t)?.romanized ?? ""), parts: texts.map((t) => parts[t] ?? []), language: "ja" }) });
    });
    const page = await context.newPage();
    installTaskReveal(page);
    const errors: string[] = [];
    page.on("pageerror", (error: Error) => { errors.push(error.message); console.log("Browser error:", error.message); });
    await page.goto(`http://127.0.0.1:${PORT}/music-layouts.html`);
    try {

    // First open: lyrics are generated automatically, song and credit fill in.
    await page.getByRole("heading", { name: "Lagu", exact: true }).waitFor({ timeout: 30000 });
    await page.waitForFunction(() => JSON.parse(localStorage.getItem("ml-config") || "{}").lyrics?.lines?.length === 3, undefined, { timeout: 20000 });
    expect(requests[0]).toEqual({});
    expect(await page.getByLabel("Sumber / kredit (wajib)").inputValue()).toBe("© 5pb. Records · Lirik: LRCLIB");
    expect(await page.evaluate(() => localStorage.getItem("ml-template"))).toBe("tmpl_music_now_playing");

    // Generate lirik again with the typed song: the request carries it.
    await page.getByRole("button", { name: "Generate lirik" }).click();
    // Lines exist already: replacing them asks first.
    await page.getByTestId("confirm-action").click();
    await page.waitForFunction(() => JSON.parse(localStorage.getItem("ml-config") || "{}").lyrics?.status === "ready" && JSON.parse(localStorage.getItem("ml-config") || "{}").lyrics?.requestId === "r2", undefined, { timeout: 20000 });
    expect(requests[1]).toEqual({ title: "Fatima", artist: "Kanako Itou" });

    // Karaoke romaji: the romanizer's parts are attached, then the romaji fills with the line.
    await page.getByLabel("Karaoke romaji").check();
    await page.waitForFunction(() => { const c = JSON.parse(localStorage.getItem("ml-config") || "{}"); return c.lyricsKaraokeRomanized === true && c.lyrics.lines[1].romanizedParts?.length === 4; });
    // A translation typed by hand (no AI translation of whole lyrics).
    await page.getByLabel("Terjemahan baris 3").fill("Titik tak terhingga, nilai-nilai sekarang");
    await page.getByLabel("Terjemahan baris 3").press("Tab");
    await page.waitForFunction(() => JSON.parse(localStorage.getItem("ml-config") || "{}").lyrics.lines[2].translation === "Titik tak terhingga, nilai-nilai sekarang");

    const texts: Record<string, () => Promise<void>> = {
      "now-playing": async () => { await page.getByLabel("Judul di pemutar (opsional)").fill("Fatima (TV size)"); },
      "big-lyrics": async () => { await page.getByLabel("Judul di pil lagu (opsional)").fill("Fatima"); },
      vinyl: async () => { await page.getByLabel("Judul atas (opsional)").fill("Opening yang bikin **dada sesak**"); },
      "anime-credit": async () => {
        await page.getByRole("button", { name: "ENDING THEME" }).click();
        await page.getByLabel("Judul anime / seri").fill("Steins;Gate 0");
        await page.getByLabel("Judul asli lagu (opsional)").fill("ファティマ");
      },
      "lyric-meaning": async () => {
        await page.getByLabel("Judul (opsional)").fill("Lagu **Fatima** dari **Kanako Itou**");
        await page.getByLabel("Catatan (opsional)").fill("Baris ini menggambarkan dunia yang terasa palsu.");
      },
    };
    const expectInOverlay: Record<string, string> = { "now-playing": "Fatima (TV size)", "big-lyrics": "Fatima — Kanako Itou", vinyl: "dada sesak", "anime-credit": "Steins;Gate 0", "lyric-meaning": "Baris ini menggambarkan" };
    // Controls of another task open that task first (see installTaskReveal).
    installTaskReveal(page);
    const contentTab = page.getByRole("tab", { name: "Teks", exact: true });
    const styleTab = page.getByRole("tab", { name: "Media & Gaya", exact: true });

    for (const layout of MUSIC_LAYOUTS) {
      if (layout.kind !== "now-playing") {
        await openTask(page, "Template");
        await page.getByRole("button", { name: `Pakai template ${layout.name}`, exact: true }).click();
        await page.waitForFunction((slug: string) => JSON.parse(localStorage.getItem("ml-config") || "{}").layoutStyle === slug, layout.slug);
        expect(await page.evaluate(() => localStorage.getItem("ml-template"))).toBe(layout.id);
        await openTask(page, "Ekspor");
        if (await contentTab.count()) await contentTab.click();
      }
      // Song, credit and lyrics stay across designs.
      const c = await page.evaluate(saved);
      expect([c.songTitle, c.creditLine, c.lyrics.lines.length, c.lyricsKaraokeRomanized]).toEqual(["Fatima", "© 5pb. Records · Lirik: LRCLIB", 3, true]);
      await texts[layout.kind]();
      await page.waitForTimeout(700);
      const overlay = page.frameLocator('iframe[title="Preview layout musik"]');
      const credits = page.frameLocator('iframe[title="Kredit layout musik"]');
      const where = layout.kind === "anime-credit" ? credits : overlay;
      await where.locator("body", { hasText: expectInOverlay[layout.kind] }).waitFor({ timeout: 10000 });

      // Lyric Meaning starts without karaoke (a reading layout): switch it on.
      if (layout.kind === "lyric-meaning") {
        await page.getByLabel("Karaoke", { exact: true }).check();
        await page.waitForFunction(() => JSON.parse(localStorage.getItem("ml-config") || "{}").lyricsKaraoke === true);
      }
      // The lyric layer follows the playhead: line 2 with karaoke romaji at 3.6 s.
      await page.getByLabel("Posisi playback").fill("3.6");
      await page.waitForFunction(`(${lyricText})().includes("この世界は非現実")`);
      const sweeping = await page.locator(".ml-lyrics-layer [data-fill]").count();
      expect(sweeping).toBeGreaterThan(0);
      if (layout.kind === "big-lyrics") expect(await page.evaluate(lyricText)).toContain("ただ刷り込まれたビジョン");
      if (layout.kind === "lyric-meaning") expect(await page.evaluate(lyricText)).toContain("\"Dunia ini tidak nyata\"");

      // Drag the logo down 30 export px (10 screen px at a third), then resize the clip with +.
      const before = await page.evaluate(saved);
      const logo = page.getByRole("button", { name: /^Logo: geser/ });
      const box = (await logo.boundingBox())!;
      const scale = (await page.locator(".ml-stage").boundingBox())!.width / 1080;
      await page.mouse.move(box.x + box.width / 2, box.y + box.height / 2);
      await page.mouse.down();
      await page.mouse.move(box.x + box.width / 2, box.y + box.height / 2 + 15 * scale, { steps: 4 });
      await page.mouse.move(box.x + box.width / 2, box.y + box.height / 2 + 30 * scale, { steps: 4 });
      await page.mouse.up();
      await page.waitForFunction((top: number) => Math.abs(JSON.parse(localStorage.getItem("ml-config") || "{}").logoTop - top - 30) <= 2, before.logoTop);
      const media = page.getByRole("button", { name: new RegExp(`^${layout.kind === "vinyl" ? "Piringan" : layout.kind === "now-playing" ? "Sampul" : "Video"}: geser`) });
      await media.focus();
      // The size bar's own button (the preview's zoom and the timeline have a "Perkecil …" too).
      await page.getByRole("toolbar", { name: /^Ukuran / }).getByRole("button", { name: /^Perkecil / }).click();
      await page.waitForFunction((width: number) => JSON.parse(localStorage.getItem("ml-config") || "{}").boxWidth === width - 10, before.boxWidth);
      await page.getByRole("button", { name: "Selesai" }).click();

      // A style field: the lyric font.
      if (await styleTab.count()) await styleTab.click();
      await page.getByLabel("Font lirik").selectOption(layout.kind === "anime-credit" ? "Noto Serif JP" : "Zen Maru Gothic");
      await page.waitForFunction((family: string) => JSON.parse(localStorage.getItem("ml-config") || "{}").lyricsFontFamily === family, layout.kind === "anime-credit" ? "Noto Serif JP" : "Zen Maru Gothic");
      if (await contentTab.count()) await contentTab.click();
      await page.waitForTimeout(500);
      await page.screenshot({ path: resolve(shots, `${layout.kind}-desktop.png`), fullPage: true });
      await page.locator(".ml-stage").screenshot({ path: resolve(shots, `${layout.kind}-preview.png`) });
    }

    // Persistence: a reload opens the last design with every edit.
    const last = await page.evaluate(saved);
    await page.reload();
    await page.getByRole("heading", { name: "Lagu", exact: true }).waitFor({ timeout: 30000 });
    await page.frameLocator('iframe[title="Preview layout musik"]').locator("#ml-note", { hasText: "Baris ini menggambarkan" }).waitFor();
    await page.waitForTimeout(800);
    const reloaded = await page.evaluate(saved);
    for (const key of ["layoutStyle", "logoTop", "boxWidth", "lyricsFontFamily", "note", "cardTitle", "seriesName", "originalTitle", "themeType", "lyricsKaraokeRomanized"]) expect({ key, value: reloaded[key] }).toEqual({ key, value: last[key] });
    expect(reloaded.lyrics.lines[2].translation).toBe("Titik tak terhingga, nilai-nilai sekarang");

    // Render guard: the credit line is required.
    await page.getByLabel("Sumber / kredit (wajib)").fill("");
    await page.evaluate(() => (window as any).editor.renderSavedOutput());
    await page.getByText("Isi baris kredit/sumber lagu sebelum render.").first().waitFor();
    expect(await page.evaluate(() => (window as any).renderRequested)).toBeUndefined();

    for (const [name, width, height] of [["mobile", 375, 812], ["desktop-final", 1440, 1100]] as const) {
      await page.setViewportSize({ width, height });
      await page.waitForTimeout(400);
      expect(await page.evaluate(() => document.documentElement.scrollWidth <= window.innerWidth)).toBe(true);
      await page.screenshot({ path: resolve(shots, `lyric-meaning-${name}.png`), fullPage: true });
    }
    expect(errors).toEqual([]);
    console.log(`Music layout screenshots: ${shots}`);
    } catch (failure) {
      // Evidence for a failing run: the page and any alerts.
      await page.screenshot({ path: resolve(shots, "failure.png"), fullPage: true }).catch(() => {});
      console.log("Alerts:", await page.locator('[role="alert"]').allInnerTexts().catch(() => []), "saved:", JSON.stringify(await page.evaluate(saved).catch(() => ({}))).slice(0, 400));
      throw failure;
    }
  } finally {
    await browser.close();
    server.kill();
    await Promise.all(files.map((file) => unlink(file).catch(() => {})));
  }
}, 240000);
