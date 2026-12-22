import { expect, test } from "bun:test";
import { createRequire } from "node:module";
import { mkdir, unlink, writeFile } from "node:fs/promises";
import { resolve } from "node:path";
import { makeLayer, validateReelsCard } from "../packages/template-engine/src";
import { MOKULTUR } from "./helpers/mokultur-brand";
import { openTask, openTaskAdvanced } from "./helpers/studio-tasks";
import { viteAliases } from "./helpers/vite-aliases";
const { chromium } = createRequire(new URL("../apps/web/package.json", import.meta.url))("playwright");

/**
 * The controls every editor shares, in the real editors: sizes that can be typed (SizeField),
 * moments (TimeField), the logo and footer blocks (LogoField, FooterField) and the workspace's
 * saved title styles (TextStylesField). EDITOR_CONTROLS_SHOTS=<dir> keeps screenshots.
 */
const doc = { version: 1, format: "9:16", background: "#101014", layers: [
  makeLayer("video", { x: 0, y: 0, w: 1080, h: 1920 }, "v"),
  makeLayer("text", { bind: "title", x: 112, y: 1166, w: 856, h: 218, size: 80 }, "t"),
] };
const subtitle = { enabled: true, offsetSeconds: 0, lines: [{ start: 1.25, end: 3.5, text: "Baris satu" }] };
const REELS: Record<string, { templateId: string; config: Record<string, unknown> }> = {
  "classic-white": { templateId: "tmpl_classic_white_reels", config: { layoutStyle: "classic-white", headlineSize: 64, headlineColor: "#000000", subtitles: subtitle } },
  "reels-card": { templateId: "tmpl_reels_card", config: { layoutStyle: "reels-card", cardStartSeconds: 2, cardDurationSeconds: 2, logoWidth: 333 } },
  "highlight-reels": { templateId: "tmpl_highlight_reels", config: { layoutStyle: "highlight-reels" } },
  "kutipan-reels": { templateId: "tmpl_kutipan_reels", config: { layoutStyle: "kutipan-reels", source: "Uji" } },
  "reels-quote": { templateId: "tmpl_reels_quote", config: { layoutStyle: "reels-quote", quoteText: "Satu dua" } },
  "music-now-playing": { templateId: "tmpl_music_now_playing", config: { layoutStyle: "music-now-playing", songTitle: "Lagu", creditLine: "Musik: Uji", lyrics: { status: "ready", lines: [{ start: 1, end: 3, text: "Baris satu" }] } } },
  "song-lyrics": { templateId: "tmpl_song_lyrics", config: { layoutStyle: "song-lyrics", songTitle: "Lagu", creditLine: "Musik: Uji", lyrics: { status: "ready", lines: [{ start: 1, end: 3, text: "Baris satu" }] } } },
  "layers-reel": { templateId: "tmpl_layers_reel", config: { layoutStyle: "layers-reel", layerDoc: doc } },
};
/** Photo designs, with the logo hidden the old way (`logoVisible: false`) and a template title style. */
const PHOTOS: Record<string, { templateId: string; style: Record<string, unknown>; editorialStyle?: Record<string, unknown> }> = {
  classic: { templateId: "tmpl_classic_white_images", style: { logoVisible: false, logoVariant: "ngobrolin" }, editorialStyle: { headline: { fontFamily: "barlow-condensed", fontSize: 70, color: "#112233" } } },
  plain: { templateId: "tmpl_classic_white_images", style: {} },
  single: { templateId: "tmpl_single_image", style: {} },
  quote: { templateId: "tmpl_quote_card", style: {} },
  tweet: { templateId: "tmpl_tweet_card", style: {}, editorialStyle: { headline: { fontSize: 44, color: "#000000" } } },
};
const PORT = 3143, NAME = "editor-controls-validation";

test("sizes, logo, footer, moments and saved styles work the same in the editors", async () => {
  const root = resolve("apps/web");
  const files: string[] = [];
  const write = async (ext: string, body: string) => { const file = resolve(root, `${NAME}.${ext}`); files.push(file); await writeFile(file, body); };
  await write("vite.ts", `import { defineConfig } from "vite"; import { svelte } from "@sveltejs/vite-plugin-svelte"; import tailwindcss from "@tailwindcss/vite"; export default defineConfig({publicDir:"static",plugins:[tailwindcss(),svelte({configFile:false})],resolve:{alias:${JSON.stringify(viteAliases(root))}},server:{host:"127.0.0.1",port:${PORT},strictPort:true}});`);
  await write("html", `<html><head><meta name="viewport" content="width=device-width,initial-scale=1"></head><body><div id="app"></div><script type="module" src="/${NAME}.ts"></script></body></html>`);
  // As the content page holds it: deep reactive data, bound to the editor.
  await write("svelte", `<script lang="ts">
    import CarouselEditor from './src/lib/components/CarouselEditor.svelte';
    let { initial, ...rest }: any = $props();
    let data = $state(initial);
  </script>
  <CarouselEditor bind:data output={data.outputs[0]} {...rest} />`);
  await write("ts", `
    import { mount } from 'svelte';
    import { writable } from 'svelte/store';
    import CanvaEditor from './src/lib/components/CanvaEditor.svelte';
    import PhotoPage from './${NAME}.svelte';
    import './src/app.css';
    const params = new URLSearchParams(location.search), reels = ${JSON.stringify(REELS)}, photos = ${JSON.stringify(PHOTOS)};
    if (params.has('dark')) document.documentElement.classList.add('dark');
    const context = new Map([[Symbol.for('ngomten.workspace-brand'), writable(${JSON.stringify(MOKULTUR)})]]);
    const target = document.getElementById('app')!;
    (window as any).saves = 0;
    if (params.has('reel')) {
      const name = params.get('reel')!, design = reels[name];
      const config = JSON.parse(localStorage.getItem('reel-' + name) || 'null') || { headline: 'Judul uji', category: 'UJI', source: 'Uji', mediaAssetId: 'image', ...design.config };
      mount(CanvaEditor, { target, context, props: {
        content: { id: 'fixture', title: 'Uji kontrol' }, output: { id: 'out', type: 'video', templateId: design.templateId, config },
        assets: [{ id: 'image', contentId: 'fixture', storageKey: 'fixture.mp4', type: 'video', width: 640, height: 360, duration: Number(params.get('seconds')) || 8, originalFilename: 'uji.mp4' }],
        templates: Object.values(reels).map((d: any) => ({ id: d.templateId, name: d.templateId, defaultConfig: {} })), captions: [],
        onSave: async (config: any) => { (window as any).saves++; localStorage.setItem('reel-' + name, JSON.stringify(config)); }, onRender: async () => {},
      } });
    } else {
      const design = photos[params.get('photo')!];
      const output = { id: 'carousel', type: 'carousel', templateId: design.templateId, name: 'Carousel', status: 'draft', config: { imageMode: 'carousel', editorialStyle: design.editorialStyle || {} } };
      const data = { content: { id: 'fixture', title: 'Uji kontrol' }, outputs: [output], captions: [], metadata: [], assets: [{ id: 'image', role: 'source', type: 'image', storageKey: 'fixture.svg', originalFilename: 'fixture.svg' }],
        slides: [{ id: 'slide-1', outputId: 'carousel', position: 1, templateSlideType: 'cover', content: { title: 'Cerita di balik layar', badge: 'FILM', subtitle: 'Dari naskah', image: 'image' }, styleOverrides: design.style }] };
      mount(PhotoPage, { target, context, props: { initial: data, templates: Object.values(photos).map((d: any) => ({ id: d.templateId, type: 'carousel', isActive: true, name: d.templateId })), onSaveOutputConfig: async () => {}, onSaveTemplateDefault: async () => {} } as any });
    }
  `);
  const server = Bun.spawn([process.execPath, "x", "vite", "--config", `${NAME}.vite.ts`], { cwd: root, stdout: "ignore", stderr: "ignore" });
  const browser = await chromium.launch({ headless: true, ...(process.env.CHROME_PATH ? { executablePath: process.env.CHROME_PATH } : {}), args: ["--no-sandbox"] });
  const errors: string[] = [];
  const shots = process.env.EDITOR_CONTROLS_SHOTS;
  if (shots) await mkdir(shots, { recursive: true });
  try {
    const base = `http://127.0.0.1:${PORT}/${NAME}.html`;
    for (let attempt = 0; attempt < 80; attempt++) { try { if ((await fetch(base)).ok) break; } catch {} await Bun.sleep(500); }
    const context = await browser.newContext({ viewport: { width: 1440, height: 1000 } });
    let styles: unknown[] = [], page_style: any = null, stylePatches = 0;
    await context.route("**/api/**", (route: any) => {
      const request = route.request(), url = request.url();
      if (url.includes("/api/text-styles")) {
        if (request.method() === "PUT") styles = request.postDataJSON().styles;
        return route.fulfill({ json: { styles } });
      }
      if (url.includes("/api/storage/branding/upload")) return route.fulfill({ json: { storageKey: "branding/logo-uji.svg" } });
      if (url.includes("/api/storage/")) return route.fulfill({ contentType: "image/svg+xml", body: '<svg xmlns="http://www.w3.org/2000/svg" width="1080" height="1350"><rect width="1080" height="1350" fill="#3d5c65"/></svg>' });
      if (request.method() === "PATCH" && url.includes("/slides/")) { const body = request.postDataJSON(); if (body.styleOverrides) { page_style = body.styleOverrides; stylePatches++; } }
      return route.fulfill({ json: { success: true } });
    });
    const page = await context.newPage();
    page.on("pageerror", (error: Error) => errors.push(error.message));
    const open = async (query: string) => {
      await page.goto(`${base}?${query}`);
      await page.locator(".studio-rail, .studio-bottombar").filter({ visible: true }).first().waitFor({ timeout: 40_000 }).catch((error: Error) => { throw new Error(`${query}: ${error.message}\n${errors.join("\n")}`); });
      await page.waitForTimeout(500);
    };
    const reel = (name: string) => page.evaluate((key: string) => JSON.parse(localStorage.getItem(`reel-${key}`) || "null"), name);
    const until = async (label: string, read: () => Promise<unknown>, wanted: unknown) => {
      let now: unknown;
      for (let i = 0; i < 40; i++) { now = await read(); if (JSON.stringify(now) === JSON.stringify(wanted)) break; await page.waitForTimeout(150); }
      expect({ label, now }).toEqual({ label, now: wanted } as any);
    };
    const shot = async (name: string) => { if (shots) await page.screenshot({ path: resolve(shots, `${name}.png`) }); };
    const saves = () => page.evaluate(() => (window as any).saves as number);
    /** The number of a size, typed the way a person would. */
    const type = async (name: string, value: string, key = "Enter") => { const box = page.getByLabel(`${name}, angka`, { exact: true }).first(); await box.click(); await box.fill(value); await box.press(key); };

    // --- Classic White: sizes are typed, with a comma, inside their range ---
    await open("reel=classic-white");
    await openTask(page, "Judul");
    await type("Ukuran judul", "72");
    await until("typed size", async () => (await reel("classic-white"))?.headlineSize, 72);
    await type("Ukuran judul", "500");
    await until("over the end", async () => (await reel("classic-white"))?.headlineSize, 90);
    await type("Ukuran judul", "40", "Escape");
    expect(await page.getByLabel("Ukuran judul, angka", { exact: true }).inputValue()).toBe("90");
    await page.getByLabel("Ukuran judul, angka", { exact: true }).press("ArrowDown");
    await until("one step down", async () => (await reel("classic-white"))?.headlineSize, 88);
    // Looking at a field writes nothing.
    await page.waitForTimeout(1500);
    const before = await saves();
    await page.getByLabel("Ukuran judul, angka", { exact: true }).click();
    await page.keyboard.press("Tab");
    await openTask(page, "Subtitle");
    const start = page.getByLabel("Mulai baris 1", { exact: true });
    expect(await start.inputValue()).toBe("0:01,25");
    await start.click();
    await page.keyboard.press("Tab");
    await page.waitForTimeout(1500);
    expect(await saves()).toBe(before);
    await start.fill("0:02,5");
    await start.press("Enter");
    await until("subtitle start", async () => (await reel("classic-white"))?.subtitles?.lines?.[0]?.start, 2.5);
    // The end never lands before the start.
    const lineEnd = page.getByLabel("Selesai baris 1", { exact: true });
    await lineEnd.fill("0:01");
    await lineEnd.press("Enter");
    await until("subtitle end", async () => { const line = (await reel("classic-white"))?.subtitles?.lines?.[0]; return [line?.start, line?.end]; }, [2.5, 2.6]);
    expect(await lineEnd.inputValue()).toBe("0:02,6");
    await shot("subtitle");

    // Logo: the choice, percent, the side; "Tanpa logo" hides what belongs to it.
    await openTask(page, "Logo");
    await type("Ukuran logo", "120");
    await until("logo size", async () => (await reel("classic-white"))?.logoScale, 1.2);
    await page.locator("[data-logo-field]").getByRole("button", { name: "Tengah", exact: true }).click();
    await until("logo side", async () => (await reel("classic-white"))?.logoPosition, "center");
    await shot("classic-logo");
    await page.getByLabel("Pilihan logo").selectOption("none");
    expect(await page.getByRole("slider", { name: "Ukuran logo" }).count()).toBe(0);
    await openTask(page, "Footer");
    await page.getByRole("combobox", { name: "Isi footer" }).selectOption("text");
    await page.getByLabel("Teks footer").fill("@uji");
    await until("footer text", async () => { const c = await reel("classic-white"); return [c?.logoType, c?.footerType, c?.watermark]; }, ["none", "text", "@uji"]);

    // --- Saved style, made on a Reels title ---
    await openTask(page, "Judul");
    await page.getByRole("button", { name: "Simpan gaya ini" }).click();
    await page.getByLabel("Nama gaya").fill("Judul besar");
    await page.getByRole("button", { name: "Simpan", exact: true }).click();
    await page.getByRole("button", { name: "Judul besar", exact: true }).waitFor();
    expect(await page.getByRole("button", { name: "Judul besar", exact: true }).getAttribute("aria-pressed")).toBe("true");
    expect(styles).toHaveLength(1);
    await shot("reels-title");

    // --- Reels Card: a size between two steps of the slider stays as it is; own logo and footer ---
    await open("reel=reels-card");
    await openTask(page, "Logo");
    await shot("card-logo");
    await page.getByLabel("Pilihan logo").selectOption("custom");
    await page.getByText("Belum ada file, jadi logo belum tampil.", { exact: false }).waitFor();
    await openTask(page, "Footer");
    await page.getByRole("combobox", { name: "Isi footer" }).selectOption("text");
    await until("card footer starts as the brand's handle", async () => { const c = await reel("reels-card"); return [c?.logoType, c?.footerType, c?.watermark, c?.logoWidth]; }, ["custom", "text", MOKULTUR.instagram, 333]);
    // A text footer's size is its letters'; the box it stands in keeps its own field.
    await page.getByLabel("Ukuran footer, angka").fill("200");
    await page.keyboard.press("Enter");
    await until("footer text size", async () => { const c = await reel("reels-card"); return [c?.footerSize, c?.footerWidth ?? 330]; }, [36, 330]);
    await shot("card-footer");
    await openTask(page, "Kartu");
    const cardStart = page.getByLabel("Mulai", { exact: true }).filter({ visible: true });
    await cardStart.fill("1:05");
    await cardStart.press("Enter");
    await until("card start", async () => (await reel("reels-card"))?.cardStartSeconds, 65);

    // --- Potong video: the end can be typed once "Sampai akhir video" is off ---
    const trimEnd = page.getByTestId("trim-end"), toEnd = page.getByRole("checkbox", { name: /^Sampai / }).filter({ visible: true });
    const cut = async () => { const c = await reel("reels-card"); return [c?.mediaTrimStart ?? 0, c?.mediaTrimEnd ?? null]; };
    await openTask(page, "Gambar / Video");
    await toEnd.uncheck();
    expect(await trimEnd.isEnabled()).toBe(true);
    await trimEnd.fill("0:05");
    await trimEnd.press("Enter");
    await until("trim end", cut, [0, 5]);
    await toEnd.check();
    await until("whole video again", cut, [0, null]);
    // A video over three minutes: Reels Card uses its first 180 seconds, so nothing later can be picked.
    await open("reel=reels-card&seconds=245");
    await openTask(page, "Gambar / Video");
    await page.getByText("Video ini 4:05", { exact: false }).waitFor();
    expect(await page.getByTestId("trim-result").innerText()).toBe("Hasil 180,0 dtk");
    await toEnd.uncheck();
    await trimEnd.fill("3:20");
    await trimEnd.press("Enter");
    const trimFrom = page.getByTestId("trim-start");
    await trimFrom.fill("3:10");
    await trimFrom.press("Enter");
    await until("cut inside the first three minutes", cut, [179.5, 180]);
    expect(validateReelsCard(await reel("reels-card"), 180)).toBeNull();
    await shot("card-long-video");

    // --- Every other reel design has the same two blocks ---
    for (const name of ["highlight-reels", "reels-quote", "song-lyrics", "kutipan-reels", "music-now-playing"]) {
      await open(`reel=${name}`);
      await openTask(page, "Logo");
      expect({ name, logo: await page.locator("[data-logo-field]").filter({ visible: true }).count() }).toEqual({ name, logo: 1 });
      const size = page.getByRole("slider", { name: "Ukuran logo" });
      expect({ name, size: (await size.getAttribute("aria-valuetext"))?.endsWith("%") }).toEqual({ name, size: true });
      await shot(`${name}-logo`);
      if (name === "kutipan-reels" || name === "music-now-playing") continue; // draw no footer
      await openTask(page, "Footer");
      expect({ name, footer: await page.locator("[data-footer-field]").filter({ visible: true }).count() }).toEqual({ name, footer: 1 });
    }

    // --- A builder design's text takes the saved style ---
    await open("reel=layers-reel");
    await openTask(page, "Judul");
    await page.getByRole("button", { name: "Judul besar", exact: true }).click();
    await until("builder text", async () => { const t = (await reel("layers-reel"))?.layerDoc?.layers?.find((l: any) => l.id === "t"); return t && [t.size, t.color.toUpperCase()]; }, [88, "#000000"]);
    await shot("builder-title");

    // --- Photo pages: a logo hidden the old way reads as "Tanpa logo" and comes back as it was ---
    await open("photo=classic");
    await openTask(page, "Logo");
    expect(await page.getByLabel("Pilihan logo").inputValue()).toBe("none");
    expect(stylePatches).toBe(0);
    await page.getByLabel("Pilihan logo").selectOption("mokultur");
    await until("logo back", async () => [page_style?.logoVisible, page_style?.logoVariant], [true, "mokultur"]);
    await shot("photo-logo");
    await page.getByLabel("Pilihan logo").selectOption("none");
    await until("logo hidden", async () => [page_style?.logoVisible, page_style?.logoVariant], [false, "mokultur"]);
    await openTask(page, "Footer");
    await page.getByRole("combobox", { name: "Isi footer" }).selectOption("text");
    await until("photo footer", async () => page_style?.footerType, "text");
    await shot("photo-footer");
    await openTask(page, "Judul");
    await page.getByRole("group", { name: "Warna judul" }).getByRole("button", { name: "Neon" }).click();
    // The template's own title font is still there: a page's title style replaces the template's as a whole.
    await until("chip", async () => [page_style?.headline?.color, page_style?.headline?.fontFamily], ["#F1FF32", "barlow-condensed"]);
    await page.getByRole("button", { name: "Judul besar", exact: true }).click();
    await until("photo title", async () => [page_style?.headline?.fontSize, page_style?.headline?.color], [88, "#000000"]);
    // Every change is stored, also after the page's nested styles were (they are reactive data then).
    await page.getByRole("group", { name: "Warna judul" }).getByRole("button", { name: "Putih" }).click();
    await until("a later chip", async () => page_style?.headline?.color, "#FFFFFF");
    await page.getByLabel("Ukuran maksimum, angka").fill("52");
    await page.keyboard.press("Enter");
    await until("a typed size", async () => page_style?.headline?.fontSize, 52);
    await shot("photo-title");
    // Most pages store no title size: the slider starts at the size the design draws, and nothing is written for it.
    page_style = null;
    await open("photo=plain");
    await openTask(page, "Judul");
    expect(await page.getByLabel(/^Ukuran (judul|maksimum), angka$/).filter({ visible: true }).inputValue()).toBe("68");
    expect(await page.getByText("Gaya tersimpan", { exact: true }).filter({ visible: true }).count()).toBe(1);
    expect(page_style).toBeNull();
    await page.getByRole("group", { name: "Warna judul" }).getByRole("button", { name: "Hitam" }).click();
    await until("a colour alone", async () => [page_style?.headline?.color, page_style?.headline?.fontSize], ["#000000", undefined]);
    // The Tweet card's text colour is its theme's: no colour chips and no saved styles that would do nothing.
    await open("photo=tweet");
    await openTask(page, "Judul");
    await shot("photo-tweet");
    await page.getByLabel(/^Ukuran .*angka$/).filter({ visible: true }).first().waitFor();
    expect(await page.getByRole("group", { name: "Warna judul" }).filter({ visible: true }).count()).toBe(0);
    expect(await page.getByText("Gaya tersimpan", { exact: true }).filter({ visible: true }).count()).toBe(0);
    for (const name of ["single", "quote"]) {
      await open(`photo=${name}`);
      await openTask(page, "Logo");
      expect({ name, logos: await page.getByLabel("Pilihan logo").filter({ visible: true }).count() }).toEqual({ name, logos: 1 });
      expect({ name, letak: await page.getByText("Letak logo", { exact: true }).filter({ visible: true }).count() }).toEqual({ name, letak: name === "single" ? 1 : 0 });
      await shot(`${name}-logo`);
    }

    // --- Phones: one column, nothing wider than the screen, dark too ---
    for (const [width, dark] of [[375, false], [768, false], [375, true]] as const) {
      await page.setViewportSize({ width, height: 812 });
      for (const [query, tasks] of [["reel=classic-white", ["Judul", "Logo", "Footer"]], ["reel=reels-card", ["Logo", "Kartu"]], ["photo=classic", ["Judul", "Logo"]]] as const) {
        await open(query + (dark ? "&dark" : ""));
        for (const task of tasks) {
          await openTask(page, task);
          expect({ width, query, task, wide: await page.evaluate(() => document.documentElement.scrollWidth > window.innerWidth) }).toEqual({ width, query, task, wide: false });
          await shot(`${width}${dark ? "-dark" : ""}-${query.replace("=", "-")}-${task}`);
        }
      }
    }
    expect(errors).toEqual([]);
  } finally {
    await browser.close();
    server.kill();
    await server.exited;
    await Promise.all(files.map((file) => unlink(file).catch(() => {})));
  }
}, 600_000);
