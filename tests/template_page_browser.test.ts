import { expect, test } from "bun:test";
import { createRequire } from "node:module";
import { mkdir, readFile, unlink, writeFile } from "node:fs/promises";
import { resolve } from "node:path";
import { viteAliases } from "./helpers/vite-aliases";
const { chromium } = createRequire(new URL("../apps/web/package.json", import.meta.url))("playwright");

/** The Template page with a full workspace: previews are drawn near the view, not all at once. */
const PORT = 3155, NAME = "template-page-validation";

for (const which of ["templates", "template-bank"] as const) test(`${which}: only the previews near the view are drawn`, async () => {
  const root = resolve("apps/web");
  const seed = JSON.parse(await readFile("packages/database/seeds/templates.json", "utf8")).templates as Array<{ id: string; name: string; type: string }>;
  const templates = seed.slice(0, 50).map((row, sort) => ({ id: row.id, name: row.name, bankName: row.name, displayName: null, type: row.type, isActive: true, bankActive: true, isEnabled: true, sort, defaultConfig: {}, hasSavedDefault: false, workspaceCount: 1 }));
  const files: string[] = [];
  const write = async (ext: string, body: string) => { const file = resolve(root, `${NAME}.${ext}`); files.push(file); await writeFile(file, body); return file; };
  const nav = await write("nav.ts", "export const invalidateAll = async () => {}; export const goto = async () => {}; export const beforeNavigate = () => {}; export const replaceState = () => {};");
  const stores = await write("stores.ts", 'import { writable } from "svelte/store"; export const navigating = writable(null); export const page = writable({ data: { workspace: { id: "ws_uji", name: "Workspace uji", slug: "uji" } }, url: new URL("http://localhost/templates"), state: {} });');
  await write("vite.ts", `import { defineConfig } from "vite"; import { svelte } from "@sveltejs/vite-plugin-svelte"; import tailwindcss from "@tailwindcss/vite"; export default defineConfig({publicDir:"static",plugins:[tailwindcss(),svelte({configFile:false})],resolve:{alias:{...${JSON.stringify(viteAliases(root))},"$app/navigation":${JSON.stringify(nav)},"$app/stores":${JSON.stringify(stores)}}},server:{host:"127.0.0.1",port:${PORT},strictPort:true}});`);
  await write("svelte", `<script lang="ts">import Page from './src/routes/${which}/+page.svelte'; import { DESIGN_PRESETS } from '@ngomten/template-engine'; const layerTemplates = DESIGN_PRESETS.slice(0, 8).map((preset: any, i: number) => ({ id: "lay_" + i, name: preset.name || "Desain " + i, doc: preset.make("4:5") })); const data = { templates: ${JSON.stringify(templates)}, layerTemplates } as any;</script><Page {data} />`);
  await write("ts", `import { mount } from 'svelte'; import App from './${NAME}.svelte'; import './src/app.css'; if (new URLSearchParams(location.search).has('dark')) document.documentElement.classList.add('dark'); mount(App, { target: document.getElementById('app')! });`);
  await write("html", `<html><head><meta name="viewport" content="width=device-width,initial-scale=1"></head><body class="bg-canvas p-4"><div id="app"></div><script type="module" src="/${NAME}.ts"></script></body></html>`);
  const server = Bun.spawn([process.execPath, "x", "vite", "--config", `${NAME}.vite.ts`], { cwd: root, stdout: "ignore", stderr: "ignore" });
  const browser = await chromium.launch({ headless: true, ...(process.env.CHROME_PATH ? { executablePath: process.env.CHROME_PATH } : {}), args: ["--no-sandbox"] });
  const shots = process.env.PAGE_SHOTS;
  if (shots) await mkdir(shots, { recursive: true });
  try {
    const base = `http://127.0.0.1:${PORT}/${NAME}.html`;
    for (let attempt = 0; attempt < 80; attempt++) { try { if ((await fetch(base)).ok) break; } catch {} await Bun.sleep(500); }
    const errors: string[] = [];
    const page = await browser.newPage({ viewport: { width: 390, height: 844 } });
    page.on("pageerror", (error: Error) => errors.push(error.message));
    await page.goto(base);
    const cards = page.getByRole("article"), last = cards.last(), frames = () => page.locator("article iframe").count();
    if (which === "template-bank") {
      // The bank's families are rows on a phone; open them all, the longest the page gets.
      const rows = page.getByRole("button", { name: /dari \d+ aktif/ });
      await rows.first().waitFor({ timeout: 40_000 }).catch((error: Error) => { throw new Error(`${error.message}\n${errors.join("\n")}`); });
      for (const row of await rows.all()) await row.click();
      await page.evaluate(() => scrollTo(0, 0));
    }
    await cards.first().waitFor({ timeout: 40_000 }).catch((error: Error) => { throw new Error(`${error.message}\n${errors.join("\n")}`); });
    expect(await cards.count()).toBeGreaterThanOrEqual(50);
    await cards.first().locator("iframe").first().waitFor();
    await page.waitForTimeout(500);
    // A phone screen shows six cards of the bank, twelve small ones on Template; a few more wait just below it.
    expect(await frames()).toBeLessThanOrEqual(which === "templates" ? 15 : 14);
    expect(await last.locator("iframe").count()).toBe(0);
    // The empty places keep the cards' size: nothing jumps when a preview arrives.
    const tall = await page.evaluate(() => document.documentElement.scrollHeight);
    if (shots) await page.screenshot({ path: resolve(shots, `${which}-hp.png`) });
    await last.scrollIntoViewIfNeeded();
    await last.locator("iframe").first().waitFor();
    expect(await frames()).toBeLessThanOrEqual(which === "templates" ? 18 : 16);
    expect(Math.abs((await page.evaluate(() => document.documentElement.scrollHeight)) - tall)).toBeLessThanOrEqual(2);
    if (shots) { await page.setViewportSize({ width: 1440, height: 1000 }); await page.goto(base); await cards.first().locator("iframe").first().waitFor(); await page.waitForTimeout(1200); await page.screenshot({ path: resolve(shots, `${which}-desktop.png`) }); }
    expect(errors).toEqual([]);
  } finally {
    await browser.close();
    server.kill();
    for (const file of files) await unlink(file).catch(() => {});
  }
}, 90_000);
