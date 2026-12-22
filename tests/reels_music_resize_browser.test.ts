import { expect, test } from "bun:test";
import { createRequire } from "node:module";
import { writeFile, unlink, mkdir } from "node:fs/promises";
import { resolve } from "node:path";
import { MOKULTUR } from "./helpers/mokultur-brand";
import { installTaskReveal, openTask } from "./helpers/studio-tasks";
import { viteAliases } from "./helpers/vite-aliases";
const { chromium } = createRequire(new URL("../apps/web/package.json", import.meta.url))("playwright");

/**
 * Select-to-resize in the Reels Card and Music previews (CanvaEditor in Vite): click selects, a
 * corner handle resizes live, −/+ in the bar and the +/− keys step the size, focusing an inspector
 * field selects its element, Escape (and a click on the backdrop) clears, and sizes survive a reload.
 * RESIZE_SCREENSHOTS keeps screenshots of the selected states.
 */
const PORT = 3141;
const root = resolve("apps/web");
const shots = process.env.RESIZE_SCREENSHOTS || "";
const LINES = [{ start: 0, end: 30, text: "Sayonara dake datta", romanized: "Sayonara dake datta" }];
const CONFIGS = {
  reels: { templateId: "tmpl_reels_card", name: "Mokultur Reels Card", config: { layoutStyle: "reels-card", headline: "Colorcode comeback di\nConstant Change tour! **Merra tetap menjadi pilihan**", category: "Know Your Culture, Music", source: "© COLORCODE", mediaAssetId: "fixture" } },
  music: { templateId: "tmpl_song_lyrics", name: "Mokultur Music", config: { layoutStyle: "song-lyrics", songTitle: "夜に駆ける", songArtist: "YOASOBI", creditLine: "© Sony Music · Lirik: LRCLIB", mediaAssetId: "fixture", lyrics: { status: "ready", requestId: "r0", lines: LINES } } },
};
type Kind = keyof typeof CONFIGS;

async function withEditor(kind: Kind, body: (page: any, stored: () => Promise<Record<string, any>>) => Promise<void>) {
  const { templateId, name, config } = CONFIGS[kind];
  const files = [`resize-${kind}.html`, `resize-${kind}.ts`, `resize-${kind}.vite.ts`].map((file) => resolve(root, file));
  await writeFile(files[2], `import { defineConfig } from "vite"; import { svelte } from "@sveltejs/vite-plugin-svelte"; import tailwindcss from "@tailwindcss/vite"; export default defineConfig({publicDir:"static",plugins:[tailwindcss(),svelte({configFile:false})],resolve:{alias:${JSON.stringify(viteAliases(root))}},server:{host:"127.0.0.1",port:${PORT},strictPort:true}});`);
  await writeFile(files[0], `<html><head><meta name="viewport" content="width=device-width,initial-scale=1"></head><body><div id="app"></div><script type="module" src="/resize-${kind}.ts"></script></body></html>`);
  await writeFile(files[1], `
    import { mount } from 'svelte';
    import { writable } from 'svelte/store';
    import CanvaEditor from './src/lib/components/CanvaEditor.svelte';
    import './src/app.css';
    const config = JSON.parse(localStorage.getItem('resize-config') || 'null') || ${JSON.stringify(config)};
    mount(CanvaEditor, { target: document.getElementById('app')!, props: {
      content: { id: 'fixture', title: 'Fixture' }, output: { id: 'fixture-output', type: 'video', templateId: '${templateId}', config },
      assets: [{ id: 'fixture', storageKey: 'resize-fixture.svg', type: 'image', width: 1920, height: 1080 }], captions: [],
      templates: [{ id: '${templateId}', name: '${name}', defaultConfig: {} }],
      onSave: async (config: any) => { localStorage.setItem('resize-config', JSON.stringify(config)); }, onRender: async () => {},
    }, context: new Map([[Symbol.for('ngomten.workspace-brand'), writable(${JSON.stringify(MOKULTUR)})]]) });
  `);
  const server = Bun.spawn([process.execPath, "x", "vite", "--config", `resize-${kind}.vite.ts`, "--port", String(PORT)], { cwd: root, stdout: "ignore", stderr: "ignore" });
  const browser = await chromium.launch({ headless: true, ...(process.env.CHROME_PATH ? { executablePath: process.env.CHROME_PATH } : {}), args: ["--no-sandbox"] });
  try {
    for (let attempt = 0; attempt < 60; attempt++) {
      try { if ((await fetch(`http://127.0.0.1:${PORT}/resize-${kind}.html`)).ok) break; } catch {}
      await Bun.sleep(500);
    }
    const context = await browser.newContext({ viewport: { width: 1440, height: 1100 } });
    // A 16:9 picture: purple with an orange disc.
    await context.route("**/api/storage/resize-fixture.svg", (route: any) => route.fulfill({ contentType: "image/svg+xml", body: '<svg xmlns="http://www.w3.org/2000/svg" width="1920" height="1080"><rect width="1920" height="1080" fill="#7c3aed"/><circle cx="960" cy="540" r="300" fill="#f97316"/></svg>' }));
    await context.route("**/api/outputs/fixture-output/lyrics", (route: any) => route.fulfill({ contentType: "application/json", body: JSON.stringify({ lyrics: config.lyrics }) }));
    const page = await context.newPage();
    installTaskReveal(page);
    const errors: string[] = [];
    page.on("pageerror", (error: Error) => { errors.push(error.message); console.log("Browser error:", error.message); });
    await page.goto(`http://127.0.0.1:${PORT}/resize-${kind}.html`);
    await body(page, () => page.evaluate(() => JSON.parse(localStorage.getItem("resize-config") || "{}")));
    expect(errors).toEqual([]);
    await context.close();
  } finally {
    await browser.close();
    server.kill();
    await Promise.all(files.map((file) => unlink(file).catch(() => {})));
  }
}

/** Screen point for export coordinates (x, y) on the 1080 × 1920 preview. */
const at = async (page: any, title: string, x: number, y: number) => {
  const r = (await page.locator(`iframe[title="${title}"]`).boundingBox())!;
  return { x: r.x + x * r.width / 1080, y: r.y + y * r.height / 1920 };
};
/** Drags the selection's bottom-right corner handle by (dx, dy) screen px; `during` runs before release. */
async function dragCorner(page: any, dx: number, dy: number, during: () => Promise<void> = async () => {}) {
  const corner = page.locator(".sel-handle--se");
  await corner.waitFor();
  const b = (await corner.boundingBox())!;
  await page.mouse.move(b.x + b.width / 2, b.y + b.height / 2);
  await page.mouse.down();
  await page.mouse.move(b.x + b.width / 2 + dx, b.y + b.height / 2 + dy, { steps: 6 });
  await during();
  await page.mouse.up();
}
const waitStored = (page: any, key: string, test: string, arg: number) =>
  page.waitForFunction(([k, t, a]: [string, string, number]) => { const v = JSON.parse(localStorage.getItem("resize-config") || "{}")[k]; return new Function("v", "a", `return ${t}`)(v, a); }, [key, test, arg]);
const toolbar = (page: any, name: string) => page.getByRole("toolbar", { name: `Ukuran ${name}`, exact: true });
// Tasks replace the old Teks / Media & Gaya tabs: a control opens its own task (installTaskReveal).
const openPanel = async (_page: any, _name: string) => {};
const screenshot = async (page: any, name: string) => { if (shots) { await mkdir(shots, { recursive: true }); await page.screenshot({ path: resolve(shots, `${name}.png`) }); } };

test("Reels Card: select and resize the card, logo and video in the preview", async () => {
  await withEditor("reels", async (page, stored) => {
    const frame = page.frameLocator('iframe[title="Preview Reels Card"]');
    await frame.locator("#reels-card").waitFor({ state: "visible", timeout: 20000 });
    await page.waitForFunction(() => document.querySelector("iframe")?.contentDocument?.fonts.check("400 64px Inter"));
    await page.getByRole("button", { name: /^Geser kartu/ }).waitFor();

    // Card: click selects it, the bar shows the width.
    await page.getByRole("button", { name: /^Geser kartu/ }).click();
    await toolbar(page, "kartu").waitFor();
    expect(await toolbar(page, "kartu").locator("output").innerText()).toBe("1024 px");
    await screenshot(page, "reels-card-selected-desktop");
    // Corner handle inward: the overlay card narrows live, then the width is saved.
    let liveWidth = 0;
    await dragCorner(page, -60, -10, async () => { liveWidth = Number.parseFloat(await frame.locator("#reels-card").evaluate((el: HTMLElement) => el.style.width)); });
    expect(liveWidth).toBeLessThan(1024);
    await waitStored(page, "cardWidth", "v < 1024", 0);
    const narrowed = (await stored()).cardWidth;
    expect(Number.isInteger(narrowed)).toBe(true);
    expect(Math.abs(narrowed - liveWidth)).toBeLessThanOrEqual(1);
    // −/+ in the bar: one 10 px step on the grid.
    await page.getByRole("button", { name: "Perbesar kartu" }).click();
    const plus = Math.round((narrowed + 10) / 10) * 10;
    await waitStored(page, "cardWidth", "v === a", plus);
    // + / − keys on the focused element.
    await page.getByRole("button", { name: /^Geser kartu/ }).focus();
    await page.keyboard.press("-");
    await waitStored(page, "cardWidth", "v === a", plus - 10);
    await frame.locator("#reels-card").waitFor();
    await page.waitForFunction((w: number) => (document.querySelector('iframe[title="Preview Reels Card"]') as HTMLIFrameElement)?.contentDocument?.getElementById("reels-card")?.getBoundingClientRect().width === w, plus - 10);

    // Logo: + key grows the logo width by 10.
    await page.getByRole("button", { name: /^Geser logo/ }).focus();
    await toolbar(page, "logo").waitFor();
    await page.keyboard.press("+");
    await waitStored(page, "logoWidth", "v === a", 230);
    // Corner outward grows it live.
    let liveLogo = 0;
    await dragCorner(page, 30, 10, async () => { liveLogo = Number.parseFloat(await frame.locator("#reels-logo").evaluate((el: HTMLElement) => el.style.width)); });
    expect(liveLogo).toBeGreaterThan(230);
    await waitStored(page, "logoWidth", "v > a", 230);

    // Video: a click on the picture selects it; − steps the scale by 5 %.
    const onVideo = await at(page, "Preview Reels Card", 900, 700);
    await page.mouse.click(onVideo.x, onVideo.y);
    await toolbar(page, "video").waitFor();
    expect(await toolbar(page, "video").locator("output").innerText()).toBe("100%");
    await page.getByRole("button", { name: "Perkecil video" }).click();
    await waitStored(page, "mediaScale", "v === a", 0.95);
    // Cover fills the 16:9 picture to the scaled canvas height (ffmpeg's box): 1824 × 3242.7 export px.
    const img = await page.locator('img[alt="Media Reels"]').evaluate((el: HTMLElement) => ({ w: Number.parseFloat(el.style.width), h: Number.parseFloat(el.style.height) }));
    expect(img.h).toBeCloseTo(1824, 0);
    expect(img.w).toBeCloseTo(1824 * 16 / 9, 0);
    await screenshot(page, "reels-video-selected-desktop");

    // Focusing an inspector field selects its element; Escape clears.
    await openPanel(page, "Media & Gaya");
    await page.locator("summary", { hasText: /^Logo$/ }).click();
    await page.getByRole("slider", { name: /^Ukuran logo/ }).focus();
    await toolbar(page, "logo").waitFor();
    await page.getByRole("slider", { name: "Ukuran video" }).focus();
    await toolbar(page, "video").waitFor();
    await page.getByLabel("Mulai", { exact: true }).focus();
    await toolbar(page, "kartu").waitFor();
    await page.keyboard.press("Escape");
    await page.getByRole("toolbar").waitFor({ state: "detached" });

    // Sizes survive a reload and render at the saved values.
    const saved = await stored();
    await page.reload();
    await frame.locator("#reels-card").waitFor({ state: "visible", timeout: 20000 });
    expect(await frame.locator("#reels-card").evaluate((el: HTMLElement) => el.style.width)).toBe(`${saved.cardWidth}px`);
    expect(await frame.locator("#reels-logo").evaluate((el: HTMLElement) => el.style.width)).toBe(`${saved.logoWidth}px`);
    await page.getByRole("button", { name: /^Geser kartu/ }).click();
    expect(await toolbar(page, "kartu").locator("output").innerText()).toBe(`${saved.cardWidth} px`);

    // Phone width: the bar fits and the page does not scroll sideways.
    await page.setViewportSize({ width: 375, height: 812 });
    await page.waitForTimeout(300);
    expect(await page.evaluate(() => document.documentElement.scrollWidth <= window.innerWidth)).toBe(true);
    const bar = (await toolbar(page, "kartu").boundingBox())!;
    expect(bar.x + bar.width).toBeLessThanOrEqual(375);
    for (const name of ["Perkecil kartu", "Perbesar kartu"]) expect((await page.getByRole("button", { name }).boundingBox())!.height).toBeGreaterThanOrEqual(44);
    await screenshot(page, "reels-card-selected-375");
  });
}, 120000);

test("Music: select and resize the lyrics, card, logo and video in the preview", async () => {
  await withEditor("music", async (page, stored) => {
    const frame = page.frameLocator('iframe[title="Preview Music"]');
    await frame.locator("#music-card").waitFor({ state: "visible", timeout: 20000 });
    await page.waitForFunction(() => document.querySelector(".music-lyrics-layer")?.textContent?.includes("Sayonara"));
    // The lyric block's line height is the ASS font size (its CSS font size is that size × ASS_INTER_EM).
    const lyricsSize = () => page.locator("#music-lyrics").evaluate((el: HTMLElement) => Number.parseFloat(el.style.lineHeight));

    // Lyrics: click the band, then grow the text from a corner (live), − and + step 2 px.
    await page.getByRole("button", { name: /^Geser area lirik/ }).click();
    await toolbar(page, "lirik").waitFor();
    expect(await toolbar(page, "lirik").locator("output").innerText()).toBe("64 px");
    let live = 0;
    await dragCorner(page, 40, 20, async () => { live = await lyricsSize(); });
    expect(live).toBeGreaterThan(64);
    await waitStored(page, "lyricsFontSize", "v > a", 64);
    const grown = (await stored()).lyricsFontSize;
    expect(grown).toBe(Math.round(live));
    await screenshot(page, "music-lyrics-selected-desktop");
    await page.getByRole("button", { name: "Perkecil lirik" }).click();
    await waitStored(page, "lyricsFontSize", "v === a", Math.round((grown - 2) / 2) * 2);
    const afterMinus = (await stored()).lyricsFontSize;
    await page.getByRole("button", { name: /^Geser area lirik/ }).focus();
    await page.keyboard.press("+");
    await waitStored(page, "lyricsFontSize", "v === a", afterMinus + 2);
    expect(await lyricsSize()).toBe(afterMinus + 2);

    // Card: + key widens it to the 10 px grid; the corner narrows it live.
    await page.getByRole("button", { name: /^Geser kartu lagu/ }).focus();
    await toolbar(page, "kartu").waitFor();
    await page.keyboard.press("+");
    await waitStored(page, "cardWidth", "v === a", 1030);
    let liveCard = 0;
    await dragCorner(page, -80, 0, async () => { liveCard = Number.parseFloat(await frame.locator("#music-card").evaluate((el: HTMLElement) => el.style.width)); });
    expect(liveCard).toBeLessThan(1030);
    await waitStored(page, "cardWidth", "v < a", 1030);

    // Logo: bar + grows the width.
    await page.getByRole("button", { name: /^Geser logo/ }).click();
    await page.getByRole("button", { name: "Perbesar logo" }).click();
    await waitStored(page, "logoWidth", "v === a", 230);

    // Video (blur backdrop, 16:9 contained, raised 260 px): a click on it selects it; a click on the
    // backdrop above clears the selection.
    const onVideo = await at(page, "Preview Music", 900, 640);
    await page.mouse.click(onVideo.x, onVideo.y);
    await toolbar(page, "video").waitFor();
    await page.getByRole("button", { name: "Perbesar video" }).click();
    await waitStored(page, "mediaScale", "v === a", 1.05);
    const backdrop = await at(page, "Preview Music", 900, 300);
    await page.mouse.click(backdrop.x, backdrop.y);
    await page.getByRole("toolbar").waitFor({ state: "detached" });

    // Inspector fields select their element: lyric size, logo width, song title.
    await openPanel(page, "Media & Gaya");
    await page.getByRole("slider", { name: /^Ukuran lirik/ }).focus();
    await toolbar(page, "lirik").waitFor();
    await page.locator("summary", { hasText: /^Logo$/ }).click();
    await page.getByRole("slider", { name: /^Ukuran logo/ }).focus();
    await toolbar(page, "logo").waitFor();
    await openPanel(page, "Teks");
    await page.getByLabel("Judul lagu").focus();
    await toolbar(page, "kartu").waitFor();
    await page.keyboard.press("Escape");
    await page.getByRole("toolbar").waitFor({ state: "detached" });

    // Saved sizes come back after a reload.
    const saved = await stored();
    await page.reload();
    await frame.locator("#music-card").waitFor({ state: "visible", timeout: 20000 });
    await page.waitForFunction(() => document.querySelector(".music-lyrics-layer")?.textContent?.includes("Sayonara"));
    expect(await lyricsSize()).toBe(saved.lyricsFontSize);
    expect(await frame.locator("#music-card").evaluate((el: HTMLElement) => el.style.width)).toBe(`${saved.cardWidth}px`);
    await page.getByRole("button", { name: /^Geser area lirik/ }).click();
    expect(await toolbar(page, "lirik").locator("output").innerText()).toBe(`${saved.lyricsFontSize} px`);
    await page.setViewportSize({ width: 375, height: 812 });
    await page.waitForTimeout(300);
    expect(await page.evaluate(() => document.documentElement.scrollWidth <= window.innerWidth)).toBe(true);
    await screenshot(page, "music-lyrics-selected-375");
  });
}, 120000);
