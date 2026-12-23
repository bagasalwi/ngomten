import { expect, test } from "bun:test";
import { parseByteRange } from "../apps/web/src/lib/http-range";
import { MOKULTUR } from "./helpers/mokultur-brand";
import { createRequire } from "node:module";
import { writeFile, unlink, mkdir, mkdtemp, readFile } from "node:fs/promises";
import { tmpdir } from "node:os";
import { resolve } from "node:path";
import { installTaskReveal, openTask } from "./helpers/studio-tasks";
import { viteAliases } from "./helpers/vite-aliases";
const { chromium } = createRequire(new URL("../apps/web/package.json", import.meta.url))("playwright");

const PORT = 3016;
// Tasks replace the old Teks / Media & Gaya tabs: a control opens its own task (installTaskReveal).
const openPanel = async (_page: any, _name: string) => {};
const stored = (page: any) => page.evaluate(() => JSON.parse(localStorage.getItem("highlight-config") || "{}"));

test("Mokultur Highlight editor: choose template, headline boxes per line, AI label, drag, partner logo, persists", async () => {
  const root = resolve("apps/web");
  const shots = process.env.HIGHLIGHT_SCREENSHOTS || await mkdtemp(resolve(tmpdir(), "highlight-browser-"));
  await mkdir(shots, { recursive: true });
  const mediaDir = await mkdtemp(resolve(tmpdir(), "highlight-media-"));
  const videoPath = resolve(mediaDir, "fixture.mp4"), partnerPath = resolve(mediaDir, "partner.png");
  for (const args of [
    ["-f", "lavfi", "-i", "testsrc2=s=640x360:r=30:d=6", "-c:v", "libx264", "-preset", "ultrafast", "-pix_fmt", "yuv420p", videoPath],
    ["-f", "lavfi", "-i", "color=c=0xE11D48:s=300x110", "-vf", "drawbox=x=40:y=45:w=220:h=20:color=white:t=fill", "-frames:v", "1", partnerPath],
  ]) expect(await Bun.spawn(["ffmpeg", "-y", "-v", "error", ...args], { stdout: "ignore", stderr: "ignore" }).exited).toBe(0);
  const htmlPath = resolve(root, "highlight-validation.html");
  const scriptPath = resolve(root, "highlight-validation.ts");
  const vitePath = resolve(root, "highlight-validation.vite.ts");
  await writeFile(vitePath, `import { defineConfig } from "vite"; import { svelte } from "@sveltejs/vite-plugin-svelte"; import tailwindcss from "@tailwindcss/vite"; export default defineConfig({publicDir:"static",plugins:[tailwindcss(),svelte({configFile:false})],resolve:{alias:${JSON.stringify(viteAliases(root))}},server:{host:"127.0.0.1",port:${PORT},strictPort:true}});`);
  await writeFile(htmlPath, '<html><head><meta name="viewport" content="width=device-width,initial-scale=1"></head><body><div id="app"></div><script type="module" src="/highlight-validation.ts"></script></body></html>');
  await writeFile(scriptPath, `
    import { mount } from 'svelte';
    import { writable } from 'svelte/store';
    import CanvaEditor from './src/lib/components/CanvaEditor.svelte';
    import './src/app.css';
    const saved = JSON.parse(localStorage.getItem('highlight-config') || 'null');
    const config = saved || { layoutStyle: 'classic-white', headline: 'Judul lama', source: '© Frederic', mediaAssetId: 'fixture' };
    (window as any).editor = mount(CanvaEditor, { target: document.getElementById('app')!, props: {
      content: { id: 'fixture', title: 'Frederic - Oddloop (Live)' },
      output: { id: 'fixture-output', type: 'video', templateId: saved ? localStorage.getItem('highlight-template') : 'tmpl_classic_white_reels', config },
      assets: [{ id: 'fixture', storageKey: 'highlight-fixture.mp4', type: 'video', width: 640, height: 360, duration: 6 }], captions: [],
      templates: [{ id: 'tmpl_classic_white_reels', name: 'Mokultur Classic White', defaultConfig: {} }, { id: 'tmpl_highlight_reels', name: 'Mokultur Highlight', defaultConfig: {} }],
      onSave: async (config: any, templateId: string) => { localStorage.setItem('highlight-config', JSON.stringify(config)); localStorage.setItem('highlight-template', templateId); (window as any).savedTemplate = templateId; },
      onRender: async () => { (window as any).renderRequested = true; },
    // The content page gives the editor its header, where its messages are.
    }, context: new Map<any, any>([[Symbol.for('ngomten.workspace-brand'), writable(${JSON.stringify(MOKULTUR)})], ['editor-chrome', writable({ title: 'Uji', subtitle: '', backHref: '/content', onCaption: null, items: [] })]]) });
  `);
  const server = Bun.spawn([process.execPath, "x", "vite", "--config", "highlight-validation.vite.ts", "--port", String(PORT)], { cwd: root, stdout: "ignore", stderr: "ignore" });
  const browser = await chromium.launch({ headless: true, ...(process.env.CHROME_PATH ? { executablePath: process.env.CHROME_PATH } : {}), args: ["--no-sandbox"] });
  try {
    for (let attempt = 0; attempt < 60; attempt++) {
      try { if ((await fetch(`http://127.0.0.1:${PORT}/highlight-validation.html`)).ok) break; } catch {}
      await Bun.sleep(500);
    }
    const context = await browser.newContext({ viewport: { width: 1440, height: 1100 } });
    const videoBytes = await readFile(videoPath);
    await context.route("**/api/storage/highlight-fixture.mp4", route => {
      const range = parseByteRange(route.request().headers().range || null, videoBytes.length);
      if (range === "unsatisfiable") return route.fulfill({ status: 416 });
      const bytes = range ? videoBytes.subarray(range.start, range.end + 1) : videoBytes;
      return route.fulfill({ status: range ? 206 : 200, contentType: "video/mp4", body: bytes, headers: { "Accept-Ranges": "bytes", "Content-Length": String(bytes.length), ...(range ? { "Content-Range": `bytes ${range.start}-${range.end}/${videoBytes.length}` } : {}) } });
    });
    const partnerBytes = await readFile(partnerPath);
    await context.route("**/api/storage/branding/logo_9_partner.png", route => route.fulfill({ contentType: "image/png", body: partnerBytes }));
    const uploads: string[] = [];
    await context.route("**/api/branding/upload", route => { uploads.push(route.request().method()); return route.fulfill({ contentType: "application/json", body: JSON.stringify({ success: true, storageKey: "branding/logo_9_partner.png" }) }); });
    let suggestCalls = 0;
    await context.route("**/api/outputs/fixture-output/label-suggest", route => { suggestCalls++; return route.fulfill({ contentType: "application/json", body: JSON.stringify({ suggestion: { line1: "Frederic", line2: "Oddloop", source: "ai", confidence: 0.92 } }) }); });
    const page = await context.newPage();
    installTaskReveal(page);
    const errors: string[] = [];
    page.on("pageerror", error => { errors.push(error.message); console.log("Browser error:", error.message); });
    await page.goto(`http://127.0.0.1:${PORT}/highlight-validation.html`);

    // Choose the template: headline, source and media stay with the output.
    await openTask(page, "Template");
    await page.getByRole("button", { name: /Mokultur Highlight/ }).click();
    await page.waitForFunction(() => JSON.parse(localStorage.getItem("highlight-config") || "{}").layoutStyle === "highlight-reels");
    expect(await page.evaluate(() => (window as any).savedTemplate)).toBe("tmpl_highlight_reels");
    expect(await stored(page)).toMatchObject({ headline: "Judul lama", source: "© Frederic", mediaAssetId: "fixture", canvasBg: "#FFFFFF", headlineBoxColor: "#F1FF32", aspectRatio: "9:16" });
    const frame = page.frameLocator('iframe[title="Preview Highlight"]');
    await frame.locator("#hl-logos img").first().waitFor({ state: "visible", timeout: 15000 });
    // One frame only (9:16): the preview header shows no ratio control, and the Template task has none.
    expect(await page.getByRole("button", { name: "4:5" }).count()).toBe(0);

    // Headline: every typed line gets its own neon box.
    await openPanel(page, "Teks");
    await page.getByRole("textbox", { name: "Judul", exact: true }).fill("Salah Satu Lagu Terbaik\nTHIS IS SO PEAK 🔥🥶");
    await page.waitForFunction(() => JSON.parse(localStorage.getItem("highlight-config") || "{}").headline?.includes("PEAK"));
    await frame.locator("#hl-headline-text").waitFor();
    await page.waitForFunction(() => document.querySelector<HTMLIFrameElement>('iframe[title="Preview Highlight"]')?.contentDocument?.getElementById("hl-headline-text")?.getClientRects().length === 2);
    const boxes = await frame.locator("#hl-headline-text").evaluate((el: HTMLElement) => Array.from(el.getClientRects()).map(r => ({ top: r.top, bottom: r.bottom, width: r.width })));
    expect(boxes[0].bottom).toBeLessThanOrEqual(boxes[1].top);
    expect(await frame.locator("#hl-headline-text").evaluate((el: HTMLElement) => getComputedStyle(el).backgroundColor)).toBe("rgb(241, 255, 50)");

    // Label: AI suggestion is offered, never applied until "Pakai".
    await page.getByRole("button", { name: "Saran AI", exact: true }).click();
    const useSuggestion = page.getByRole("button", { name: /Saran AI: Frederic · Oddloop/ });
    await useSuggestion.waitFor();
    expect((await stored(page)).labelLine1 || "").toBe("");
    await useSuggestion.click();
    await page.waitForFunction(() => { const c = JSON.parse(localStorage.getItem("highlight-config") || "{}"); return c.labelLine1 === "Frederic" && c.labelLine2 === "Oddloop"; });
    expect(suggestCalls).toBe(1);
    await page.getByLabel("Baris 2 · lagu").fill("Oddloop (Live)");
    await page.waitForFunction(() => JSON.parse(localStorage.getItem("highlight-config") || "{}").labelLine2 === "Oddloop (Live)");
    await frame.locator("#hl-label").waitFor();
    expect(await frame.locator("#hl-label").innerText()).toContain("Oddloop (Live)");

    // Drag the headline up a little; the preview commits on release.
    const handle = page.getByRole("button", { name: /^Geser judul/ });
    await handle.waitFor();
    const box = (await handle.boundingBox())!;
    await page.mouse.move(box.x + box.width / 2, box.y + box.height / 2);
    await page.mouse.down();
    await page.mouse.move(box.x + box.width / 2 + 3, box.y + box.height / 2 - 6, { steps: 5 });
    await page.mouse.up();
    await page.waitForFunction(() => JSON.parse(localStorage.getItem("highlight-config") || "{}").headlineTop < 232);
    const afterDrag = await stored(page);
    expect(afterDrag.headlineTop).toBeGreaterThan(190);
    expect(afterDrag.headlineX).toBe(0); // snapped to the centre line
    // Arrow keys nudge the focused layer.
    await handle.focus();
    await page.keyboard.press("ArrowUp");
    await page.waitForFunction((top: number) => JSON.parse(localStorage.getItem("highlight-config") || "{}").headlineTop === top - 10, afterDrag.headlineTop);

    // Selecting the headline shows corner handles and the size bar; dragging a corner resizes it.
    expect(await page.getByRole("toolbar", { name: "Ukuran judul" }).isVisible()).toBe(true);
    const sizeBefore = (await stored(page)).headlineSize;
    const corner = page.locator(".sel-handle--se");
    await corner.waitFor();
    const cb = (await corner.boundingBox())!;
    await page.mouse.move(cb.x + cb.width / 2, cb.y + cb.height / 2);
    await page.mouse.down();
    await page.mouse.move(cb.x + cb.width / 2 + 40, cb.y + cb.height / 2 + 25, { steps: 6 });
    // Live: the overlay follows before release.
    expect(Number.parseFloat(await frame.locator("#hl-headline").evaluate((el: HTMLElement) => el.style.fontSize || "0"))).toBeGreaterThan(sizeBefore);
    await page.mouse.up();
    await page.waitForFunction((before: number) => JSON.parse(localStorage.getItem("highlight-config") || "{}").headlineSize > before, sizeBefore);
    const grown = (await stored(page)).headlineSize;
    expect(grown).toBeLessThanOrEqual(120);
    // The bar's − button steps the same key back down (2 px).
    await page.getByRole("button", { name: "Perkecil judul" }).click();
    await page.waitForFunction((g: number) => JSON.parse(localStorage.getItem("highlight-config") || "{}").headlineSize === g - 2, grown);
    // Keyboard: + on the focused element.
    await handle.focus();
    await page.keyboard.press("+");
    await page.waitForFunction((g: number) => JSON.parse(localStorage.getItem("highlight-config") || "{}").headlineSize === g, grown);
    // Back to the original size with "−" so the rest of the layout stays as the later steps expect.
    for (let size = grown; size > sizeBefore; size -= 2) {
      await page.keyboard.press("-");
      await page.waitForFunction((target: number) => JSON.parse(localStorage.getItem("highlight-config") || "{}").headlineSize === target, size - 2);
      await handle.focus();
    }
    // Focusing a related inspector field selects that element; Escape clears the selection.
    await page.getByRole("textbox", { name: "Baris 1 · artis" }).focus();
    await page.getByRole("toolbar", { name: "Ukuran label" }).waitFor();
    await page.keyboard.press("Escape");
    await page.getByRole("toolbar").waitFor({ state: "detached" });

    // Partner logo upload (Media & Gaya), shown after the Mokultur logos.
    await openPanel(page, "Media & Gaya");
    await page.getByLabel("Unggah logo partner").setInputFiles(partnerPath);
    await page.waitForFunction(() => JSON.parse(localStorage.getItem("highlight-config") || "{}").partnerLogoUrl === "/api/storage/branding/logo_9_partner.png");
    expect(uploads).toEqual(["POST"]);
    await frame.locator('#hl-logos img[alt="Logo partner"]').waitFor();
    expect(await frame.locator("#hl-logos img").count()).toBe(3);
    await page.locator("summary", { hasText: /^Logo$/ }).click();
    await page.getByRole("slider", { name: /^Ukuran logo/ }).fill("70");
    await page.waitForFunction(() => JSON.parse(localStorage.getItem("highlight-config") || "{}").logoHeight === 70);
    expect(await page.getByRole("alert").count()).toBe(0);
    await page.screenshot({ path: resolve(shots, "highlight-editor-desktop.png"), fullPage: true });

    // Reload: the saved output opens in the same template with everything kept.
    await page.reload();
    await frame.locator('#hl-logos img[alt="Logo partner"]').waitFor({ timeout: 15000 });
    // The template gallery marks the saved template as in use.
    await openTask(page, "Template");
    expect(await page.getByRole("button", { name: /Pakai template Mokultur Highlight/ }).getAttribute("aria-pressed")).toBe("true");
    expect(await frame.locator("#hl-label").innerText()).toContain("Frederic");
    expect(await stored(page)).toMatchObject({ headline: "Salah Satu Lagu Terbaik\nTHIS IS SO PEAK 🔥🥶", labelLine1: "Frederic", partnerLogoUrl: "/api/storage/branding/logo_9_partner.png", logoHeight: 70 });

    // Overflow guard: a very long headline is reported before render.
    // The Template view holds no fields: back to the title's task first, as a person would.
    await openTask(page, "Judul");
    await page.getByRole("textbox", { name: "Judul", exact: true }).fill("Judul panjang ".repeat(14));
    await page.getByText("Judul menabrak video").first().waitFor();
    await page.evaluate(() => (window as any).editor.renderSavedOutput());
    expect(await page.evaluate(() => (window as any).renderRequested)).toBeUndefined();
    await page.getByRole("textbox", { name: "Judul", exact: true }).fill("Salah Satu Lagu Terbaik\nTHIS IS SO PEAK 🔥🥶");
    await page.waitForFunction(() => !document.body.innerText.includes("Judul menabrak video"));
    await page.evaluate(() => (window as any).editor.renderSavedOutput());
    await page.waitForFunction(() => (window as any).renderRequested === true);

    for (const [name, width, height] of [["mobile", 375, 812], ["desktop-final", 1440, 1100]] as const) {
      await page.setViewportSize({ width, height });
      await page.waitForTimeout(400);
      expect(await page.evaluate(() => document.documentElement.scrollWidth <= window.innerWidth)).toBe(true);
      await page.screenshot({ path: resolve(shots, `highlight-editor-${name}.png`), fullPage: true });
    }
    expect(errors).toEqual([]);
    console.log(`Highlight editor screenshots: ${shots}`);
  } finally {
    await browser.close();
    server.kill();
    await Promise.all([htmlPath, scriptPath, vitePath].map(file => unlink(file).catch(() => {})));
  }
}, 150000);
