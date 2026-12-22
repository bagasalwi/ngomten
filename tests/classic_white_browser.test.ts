import { expect, test } from "bun:test";
import { parseByteRange } from "../apps/web/src/lib/http-range";
import { MOKULTUR } from "./helpers/mokultur-brand";
import { createRequire } from "node:module";
import { writeFile, unlink, mkdir, mkdtemp, readFile } from "node:fs/promises";
import { tmpdir } from "node:os";
import { resolve } from "node:path";
const { chromium } = createRequire(new URL("../apps/web/package.json", import.meta.url))("playwright");

const PORT = 3018;
import { openTask } from "./helpers/studio-tasks";
import { viteAliases } from "./helpers/vite-aliases";
const stored = (page: any) => page.evaluate(() => JSON.parse(localStorage.getItem("classic-config") || "{}"));
/** Waits until `fn(savedConfig, arg)` (source text, evaluated in the page) is true. */
const waitStored = (page: any, fn: string, arg?: unknown) => page.waitForFunction(([source, value]: [string, unknown]) => {
  const config = JSON.parse(localStorage.getItem("classic-config") || "{}");
  return (0, eval)(source)(config, value);
}, [fn, arg ?? null], { timeout: 10000 });
/** Screen box of a preview element. */
const screenBox = async (page: any, selector: string) => (await page.locator(selector).first().boundingBox())!;

test("Classic White: drag, select-to-resize, inspector focus selects, persists", async () => {
  const root = resolve("apps/web");
  const shots = process.env.CLASSIC_WHITE_SCREENSHOTS || await mkdtemp(resolve(tmpdir(), "classic-white-browser-"));
  await mkdir(shots, { recursive: true });
  const mediaDir = await mkdtemp(resolve(tmpdir(), "classic-white-media-"));
  const videoPath = resolve(mediaDir, "fixture.mp4");
  expect(await Bun.spawn(["ffmpeg", "-y", "-v", "error", "-f", "lavfi", "-i", "testsrc2=s=640x360:r=30:d=6", "-c:v", "libx264", "-preset", "ultrafast", "-pix_fmt", "yuv420p", videoPath], { stdout: "ignore", stderr: "ignore" }).exited).toBe(0);
  const htmlPath = resolve(root, "classic-validation.html");
  const scriptPath = resolve(root, "classic-validation.ts");
  const vitePath = resolve(root, "classic-validation.vite.ts");
  await writeFile(vitePath, `import { defineConfig } from "vite"; import { svelte } from "@sveltejs/vite-plugin-svelte"; import tailwindcss from "@tailwindcss/vite"; export default defineConfig({publicDir:"static",plugins:[tailwindcss(),svelte({configFile:false})],resolve:{alias:${JSON.stringify(viteAliases(root))}},server:{host:"127.0.0.1",port:${PORT},strictPort:true}});`);
  await writeFile(htmlPath, '<html><head><meta name="viewport" content="width=device-width,initial-scale=1"></head><body><div id="app"></div><script type="module" src="/classic-validation.ts"></script></body></html>');
  await writeFile(scriptPath, `
    import { mount } from 'svelte';
    import { writable } from 'svelte/store';
    import CanvaEditor from './src/lib/components/CanvaEditor.svelte';
    import './src/app.css';
    const saved = JSON.parse(localStorage.getItem('classic-config') || 'null');
    const config = saved || { layoutStyle: 'classic-white', headline: 'Momen puncak **Ichigo & Aizen** di TYBW', category: 'Know Your Culture, Anime', source: '© Tite Kubo / Shueisha', mediaAssetId: 'fixture', mediaScale: 1.5, headlineSize: 64 };
    (window as any).editor = mount(CanvaEditor, { target: document.getElementById('app')!, props: {
      content: { id: 'fixture', title: 'Bleach TYBW' },
      output: { id: 'fixture-output', type: 'video', templateId: 'tmpl_classic_white_reels', config },
      assets: [{ id: 'fixture', storageKey: 'classic-fixture.mp4', type: 'video', width: 640, height: 360, duration: 6 }], captions: [],
      templates: [{ id: 'tmpl_classic_white_reels', name: 'Mokultur Classic White', defaultConfig: {} }],
      onSave: async (config: any, templateId: string) => { localStorage.setItem('classic-config', JSON.stringify(config)); (window as any).savedTemplate = templateId; },
      onRender: async () => { (window as any).renderRequested = true; },
    }, // The content page's header (title, ⋯ menus): the studio menu lives there.
    context: new Map<any, any>([[Symbol.for('ngomten.workspace-brand'), writable(${JSON.stringify(MOKULTUR)})], ['editor-chrome', writable({ title: 'Bleach TYBW', subtitle: 'Reels', backHref: '/content', onCaption: null, items: [] })]]) });
  `);
  const server = Bun.spawn([process.execPath, "x", "vite", "--config", "classic-validation.vite.ts", "--port", String(PORT)], { cwd: root, stdout: "ignore", stderr: "ignore" });
  const browser = await chromium.launch({ headless: true, ...(process.env.CHROME_PATH ? { executablePath: process.env.CHROME_PATH } : {}), args: ["--no-sandbox"] });
  try {
    for (let attempt = 0; attempt < 60; attempt++) {
      try { if ((await fetch(`http://127.0.0.1:${PORT}/classic-validation.html`)).ok) break; } catch {}
      await Bun.sleep(500);
    }
    const context = await browser.newContext({ viewport: { width: 1440, height: 1100 } });
    const videoBytes = await readFile(videoPath);
    await context.route("**/api/storage/classic-fixture.mp4", route => {
      const range = parseByteRange(route.request().headers().range || null, videoBytes.length);
      if (range === "unsatisfiable") return route.fulfill({ status: 416 });
      const bytes = range ? videoBytes.subarray(range.start, range.end + 1) : videoBytes;
      return route.fulfill({ status: range ? 206 : 200, contentType: "video/mp4", body: bytes, headers: { "Accept-Ranges": "bytes", "Content-Length": String(bytes.length), ...(range ? { "Content-Range": `bytes ${range.start}-${range.end}/${videoBytes.length}` } : {}) } });
    });
    const page = await context.newPage();
    const errors: string[] = [];
    page.on("pageerror", (error: Error) => { errors.push(error.message); console.log("Browser error:", error.message); });
    await page.goto(`http://127.0.0.1:${PORT}/classic-validation.html`);
    const headlineLayer = page.getByRole("button", { name: /^Geser judul/ });
    await headlineLayer.waitFor({ timeout: 15000 });
    for (const name of [/^Geser logo/, /^Geser video/, /^Geser badge kategori/, /^Geser sumber/, /^Geser footer/]) await page.getByRole("button", { name }).waitFor();
    // A click on an element opens its task in the panel (Ekspor first, so each switch shows).
    const activeTask = () => page.locator(".studio-rail button[data-active]").first().getAttribute("data-task-id");
    for (const [name, task] of [[/^Geser logo/, "logo"], [/^Geser badge kategori/, "kategori"], [/^Geser sumber/, "sumber"], [/^Geser footer/, "footer"], [/^Geser judul/, "judul"]] as const) {
      await openTask(page, "Ekspor");
      await page.getByRole("button", { name }).click();
      await page.waitForFunction((id: string) => document.querySelector(".studio-rail button[data-active]")?.getAttribute("data-task-id") === id, task);
      expect(await activeTask()).toBe(task);
    }
    await page.keyboard.press("Escape");
    // Unmoved: no transform anywhere in the Classic White markup.
    expect(await page.locator('[data-cw-part="headline"]').evaluate((el: HTMLElement) => el.style.transform)).toBe("");

    // Drag the headline up; it commits once on release and snaps to the centre line.
    const h1Before = await screenBox(page, '[data-cw-part="headline"]');
    const box = (await headlineLayer.boundingBox())!;
    await page.mouse.move(box.x + box.width / 2, box.y + box.height / 2);
    await page.mouse.down();
    await page.mouse.move(box.x + box.width / 2 + 2, box.y + box.height / 2 - 60, { steps: 6 });
    // Live: the preview follows before release, and nothing is saved yet.
    expect(await page.locator('[data-cw-part="headline"]').evaluate((el: HTMLElement) => el.style.transform)).toContain("translate(");
    expect((await stored(page)).headlineOffsetY).toBeUndefined();
    await page.mouse.up();
    await waitStored(page, "c => c.headlineOffsetY < 0");
    const afterDrag = await stored(page);
    const scale = 1080 / (await screenBox(page, "[data-cw-stage]")).width;
    expect(Math.abs(afterDrag.headlineOffsetY + 60 * scale)).toBeLessThan(6);
    expect(afterDrag.headlineOffsetX).toBe(0);
    const h1After = await screenBox(page, '[data-cw-part="headline"]');
    expect(h1After.y - h1Before.y).toBeCloseTo(afterDrag.headlineOffsetY / scale, 0);
    expect(await page.getByRole("toolbar", { name: "Ukuran judul" }).isVisible()).toBe(true);

    // Arrow keys nudge the focused layer (10 px, Alt 1 px).
    await headlineLayer.focus();
    await page.keyboard.press("ArrowUp");
    await waitStored(page, "(c, y) => c.headlineOffsetY === y - 10", afterDrag.headlineOffsetY);
    await page.keyboard.press("Alt+ArrowRight");
    await waitStored(page, "c => c.headlineOffsetX === 1");

    // Corner handle resizes the headline live, then commits headlineSize.
    const sizeBefore = (await stored(page)).headlineSize;
    const corner = page.locator(".sel-handle--se");
    await corner.waitFor();
    const cb = (await corner.boundingBox())!;
    await page.mouse.move(cb.x + cb.width / 2, cb.y + cb.height / 2);
    await page.mouse.down();
    await page.mouse.move(cb.x + cb.width / 2 + 30, cb.y + cb.height / 2 + 20, { steps: 6 });
    expect(Number.parseFloat(await page.locator('[data-cw-part="headline"]').evaluate((el: HTMLElement) => el.style.fontSize)) * 3).toBeGreaterThan(sizeBefore);
    await page.mouse.up();
    await waitStored(page, "(c, b) => c.headlineSize > b", sizeBefore);
    const grown = (await stored(page)).headlineSize;
    expect(grown).toBeLessThanOrEqual(90);
    expect(grown % 2).toBe(0);
    // −/+ in the bar and the keyboard step the same key by 2 px.
    await page.getByRole("button", { name: "Perkecil judul" }).click();
    await waitStored(page, "(c, g) => c.headlineSize === g - 2", grown);
    await headlineLayer.focus();
    await page.keyboard.press("+");
    await waitStored(page, "(c, g) => c.headlineSize === g", grown);
    expect(await page.locator("[role=toolbar] output").innerText()).toBe(`${grown} px`);
    await page.screenshot({ path: resolve(shots, "classic-white-editor-selected.png") });

    // Dragging the video moves only the video: the headline stays where it is.
    const mediaLayer = page.getByRole("button", { name: /^Geser video/ });
    const h1BeforeMedia = await screenBox(page, '[data-cw-part="headline"]');
    const headlineYBeforeMedia = (await stored(page)).headlineOffsetY;
    const mb = (await mediaLayer.boundingBox())!;
    await page.mouse.move(mb.x + mb.width / 2, mb.y + mb.height / 2);
    await page.mouse.down();
    await page.mouse.move(mb.x + mb.width / 2, mb.y + mb.height / 2 + 30, { steps: 5 });
    await page.mouse.up();
    await waitStored(page, "c => c.mediaOffsetY > 0");
    const afterMedia = await stored(page);
    expect(afterMedia.mediaOffsetY % 2).toBe(0);
    // The copy block follows the video's bottom edge, so its offsets absorb the move.
    expect(afterMedia.headlineOffsetY).toBe(headlineYBeforeMedia - afterMedia.mediaOffsetY);
    expect(afterMedia.badgeOffsetY).toBe(-afterMedia.mediaOffsetY);
    const h1AfterMedia = await screenBox(page, '[data-cw-part="headline"]');
    expect(Math.abs(h1AfterMedia.y - h1BeforeMedia.y)).toBeLessThan(1);
    const media = await screenBox(page, "[data-classic-media]");
    expect(media.y - mb.y).toBeCloseTo(afterMedia.mediaOffsetY / scale, 0);
    expect(await page.getByRole("toolbar", { name: "Ukuran video" }).isVisible()).toBe(true);
    // A click on the video without dragging still plays it.
    await mediaLayer.click();
    await page.waitForFunction(() => { const v = document.querySelector("[data-classic-media] video") as HTMLVideoElement; return v && !v.paused; });
    await mediaLayer.click();

    // Logo: drag sideways, then grow with the bar's + button.
    const logoLayer = page.getByRole("button", { name: /^Geser logo/ });
    const lb = (await logoLayer.boundingBox())!;
    await page.mouse.move(lb.x + lb.width / 2, lb.y + lb.height / 2);
    await page.mouse.down();
    await page.mouse.move(lb.x + lb.width / 2 - 50, lb.y + lb.height / 2 + 10, { steps: 5 });
    await page.mouse.up();
    await waitStored(page, "c => c.logoOffsetX < 0");
    const logoScale = (await stored(page)).logoScale;
    await page.getByRole("button", { name: "Perbesar logo" }).click();
    await waitStored(page, "(c, s) => Math.abs(c.logoScale - (s + 0.05)) < 1e-9", logoScale);

    // Focusing an inspector field selects its element; Escape clears the selection.
    await openTask(page, "Sumber");
    await page.getByLabel("Sumber / kredit").focus();
    await page.getByRole("toolbar", { name: "Ukuran sumber" }).waitFor();
    await page.getByRole("button", { name: "Perbesar sumber" }).click();
    await waitStored(page, "c => c.sourceScale === 1.05");
    await openTask(page, "Kategori");
    await page.getByRole("textbox", { name: "Kategori" }).focus();
    await page.getByRole("toolbar", { name: "Ukuran badge" }).waitFor();
    await openTask(page, "Judul");
    await page.getByRole("textbox", { name: "Judul", exact: true }).focus();
    await page.getByRole("toolbar", { name: "Ukuran judul" }).waitFor();
    await page.keyboard.press("Escape");
    await page.getByRole("toolbar").waitFor({ state: "detached" });
    expect(await page.getByRole("alert").count()).toBe(0);
    await page.screenshot({ path: resolve(shots, "classic-white-editor-desktop.png"), fullPage: true });

    // Reload: positions and sizes come back from the saved output.
    const before = await stored(page);
    await page.reload();
    await headlineLayer.waitFor({ timeout: 15000 });
    expect(await stored(page)).toMatchObject({ headlineOffsetY: before.headlineOffsetY, headlineOffsetX: 1, headlineSize: grown, logoOffsetX: before.logoOffsetX, mediaOffsetY: before.mediaOffsetY, sourceScale: 1.05 });
    const [, tx, ty] = /translate\(([-\d.]+)px, ([-\d.]+)px\)/.exec(await page.locator('[data-cw-part="headline"]').evaluate((el: HTMLElement) => el.style.transform))!.map(Number);
    expect([Math.round(tx * 3), Math.round(ty * 3)]).toEqual([1, before.headlineOffsetY]);
    expect(Math.round(Number.parseFloat(await page.locator('[data-cw-part="headline"]').evaluate((el: HTMLElement) => el.style.fontSize)) * 3)).toBe(grown);

    // "Kembalikan posisi elemen" puts every element back (sizes stay). It belongs to no single
    // element: it is in the studio menu (⋯).
    await page.getByRole("button", { name: "Opsi studio reels" }).click();
    await page.getByRole("menuitem", { name: "Kembalikan posisi elemen" }).click();
    await waitStored(page, "c => c.headlineOffsetY === 0 && c.logoOffsetX === 0 && c.mediaOffsetY === 0");
    expect((await stored(page)).headlineSize).toBe(grown);
    expect(await page.locator('[data-cw-part="headline"]').evaluate((el: HTMLElement) => el.style.transform)).toBe("");

    await page.evaluate(() => (window as any).editor.renderSavedOutput());
    await page.waitForFunction(() => (window as any).renderRequested === true);
    for (const [name, width, height] of [["mobile", 375, 812], ["desktop-final", 1440, 1100]] as const) {
      await page.setViewportSize({ width, height });
      await page.waitForTimeout(400);
      expect(await page.evaluate(() => document.documentElement.scrollWidth <= window.innerWidth)).toBe(true);
      await page.screenshot({ path: resolve(shots, `classic-white-editor-${name}.png`), fullPage: true });
    }
    expect(errors).toEqual([]);
    console.log(`Classic White editor screenshots: ${shots}`);
  } finally {
    await browser.close();
    server.kill();
    await Promise.all([htmlPath, scriptPath, vitePath].map(file => unlink(file).catch(() => {})));
  }
}, 150000);
