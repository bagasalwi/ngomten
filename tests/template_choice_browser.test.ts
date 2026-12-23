import { expect, test } from "bun:test";
import { createRequire } from "node:module";
import { mkdir, readFile, unlink, writeFile } from "node:fs/promises";
import { resolve } from "node:path";
import { viteAliases } from "./helpers/vite-aliases";
const { chromium } = createRequire(new URL("../apps/web/package.json", import.meta.url))("playwright");

/** Template → Pilih template with the whole bank: tick ten, save them at once. */
const PORT = 3145, NAME = "template-choice-validation";

test("a workspace goes from 38 templates to ten in one save", async () => {
  const root = resolve("apps/web");
  const seed = JSON.parse(await readFile("packages/database/seeds/templates.json", "utf8"));
  const bank = (Array.isArray(seed) ? seed : seed.templates).filter((row: any) => !["tmpl_layers", "tmpl_layers_reel"].includes(row.id));
  const templates = bank.map((row: any, i: number) => ({ id: row.id, name: row.name, type: row.type, defaultConfig: {}, isEnabled: i < 38, bankActive: i !== 5 }));
  const automatic = { [templates[0].id]: ["draft otomatis"] }, usage = { [templates[0].id]: 213 };
  const files: string[] = [];
  const write = async (ext: string, body: string) => { const file = resolve(root, `${NAME}.${ext}`); files.push(file); await writeFile(file, body); return file; };
  const nav = await write("nav.ts", "export const invalidateAll = async () => {}; export const goto = async (to: string) => { (window as any).went = to; }; export const beforeNavigate = () => {}; export const replaceState = () => {};");
  const stores = await write("stores.ts", 'import { writable } from "svelte/store"; export const navigating = writable(null); export const page = writable({ data: { workspace: { id: "ws_uji", name: "Workspace uji", slug: "uji" } }, url: new URL("http://localhost/templates/pilih"), state: {} });');
  await write("vite.ts", `import { defineConfig } from "vite"; import { svelte } from "@sveltejs/vite-plugin-svelte"; import tailwindcss from "@tailwindcss/vite"; export default defineConfig({publicDir:"static",plugins:[tailwindcss(),svelte({configFile:false})],resolve:{alias:{...${JSON.stringify(viteAliases(root))},"$app/navigation":${JSON.stringify(nav)},"$app/stores":${JSON.stringify(stores)}}},server:{host:"127.0.0.1",port:${PORT},strictPort:true}});`);
  await write("svelte", `<script lang="ts">import Page from './src/routes/templates/pilih/+page.svelte'; import { Toaster } from './src/lib/components/ui/sonner/index.js'; const data = ${JSON.stringify({ templates, usage, automatic })} as any;</script><Toaster /><Page {data} />`);
  await write("ts", `import { mount } from 'svelte'; import App from './${NAME}.svelte'; import './src/app.css'; if (new URLSearchParams(location.search).has('dark')) document.documentElement.classList.add('dark'); mount(App, { target: document.getElementById('app')! });`);
  await write("html", `<html><head><meta name="viewport" content="width=device-width,initial-scale=1"></head><body class="bg-canvas p-4"><div id="app"></div><script type="module" src="/${NAME}.ts"></script></body></html>`);
  const server = Bun.spawn([process.execPath, "x", "vite", "--config", `${NAME}.vite.ts`], { cwd: root, stdout: "ignore", stderr: "ignore" });
  const browser = await chromium.launch({ headless: true, ...(process.env.CHROME_PATH ? { executablePath: process.env.CHROME_PATH } : {}), args: ["--no-sandbox"] });
  const shots = process.env.CHOICE_SHOTS;
  if (shots) await mkdir(shots, { recursive: true });
  try {
    const base = `http://127.0.0.1:${PORT}/${NAME}.html`;
    for (let attempt = 0; attempt < 80; attempt++) { try { if ((await fetch(base)).ok) break; } catch {} await Bun.sleep(500); }
    const errors: string[] = [], sent: any[] = [];
    let refuse = false;
    const page = await browser.newPage({ viewport: { width: 1440, height: 1000 } });
    page.on("pageerror", (error: Error) => errors.push(error.message));
    await page.route("**/api/**", (route: any) => {
      sent.push([route.request().method(), new URL(route.request().url()).pathname, route.request().postDataJSON()]);
      return refuse ? route.fulfill({ status: 409, json: { error: "“X” sedang dinonaktifkan di bank template." } }) : route.fulfill({ json: {} });
    });
    await page.goto(base);
    const status = page.getByRole("status").filter({ hasText: " dipilih" }), bar = page.getByRole("region", { name: "Simpan pilihan template" });
    const card = (id: string) => page.getByTestId(`choice-${id}`), box = (id: string) => card(id).getByRole("checkbox");
    const total = templates.length;
    await status.waitFor({ timeout: 40_000 }).catch((error: Error) => { throw new Error(`${error.message}\n${errors.join("\n")}`); });
    expect(await status.innerText()).toBe(`38 dari ${total} dipilih`);
    expect(await page.getByRole("checkbox").count()).toBe(total);
    expect(await bar.count()).toBe(0);
    // Only the previews near the view are drawn.
    await card(templates[0].id).locator("iframe, .template-preview, [style*=scale], svg, img").first().waitFor();
    const drawn = await page.locator("[data-testid^=choice-] iframe").count();
    expect(drawn).toBeLessThan(total / 2);
    expect(await card(templates[0].id).innerText()).toContain("213× dalam 60 hari");
    expect(await card(templates[0].id).innerText()).toContain("Dipakai draft otomatis.");
    expect(await card(templates[1].id).innerText()).toContain("0× dalam 60 hari");
    if (shots) await page.screenshot({ path: resolve(shots, "pilih-1440.png") });

    // Empty the lot, then ten: the names decide, wherever they stand in the bank.
    await page.getByRole("button", { name: "Kosongkan", exact: true }).click();
    expect(await status.innerText()).toBe(`0 dari ${total} dipilih`);
    expect(await card(templates[0].id).innerText()).toContain("Tanpa ini, draft otomatis tidak membuat desain.");
    const ten = [60, 3, 1, 12, 70, 25, 7, 41, 20, 33].map((i) => templates[i].id);
    for (const id of ten.slice(0, 9)) await card(id).click();
    await box(ten[9]).focus();
    await page.keyboard.press("Space");
    expect(await status.innerText()).toBe(`10 dari ${total} dipilih`);
    expect(await bar.innerText()).toContain("10 template aktif · 3 ditambah · 31 dimatikan · belum disimpan");

    // Filters: the bulk buttons only touch what is shown, and say so.
    await page.getByRole("group", { name: "Filter pilihan" }).getByRole("button", { name: "Dipilih", exact: true }).click();
    expect(await page.getByRole("checkbox").count()).toBe(10);
    if (shots) await page.screenshot({ path: resolve(shots, "pilih-sepuluh-1440.png") });
    await page.getByRole("group", { name: "Filter pilihan" }).getByRole("button", { name: "Semua" }).click();
    const extra = templates[50];
    await page.getByRole("searchbox", { name: "Cari template" }).fill(extra.name);
    const shown = await page.getByRole("checkbox").count();
    expect(shown).toBeGreaterThan(0);
    expect(shown).toBeLessThan(total);
    await page.getByRole("button", { name: "Pilih yang tampil" }).click();
    expect(await box(extra.id).getAttribute("aria-checked")).toBe("true");
    await page.getByRole("button", { name: "Kosongkan yang tampil" }).click();
    await page.getByRole("searchbox", { name: "Cari template" }).fill("tidak ada nama begini");
    await page.getByText("Tidak ada template yang cocok").waitFor();
    await page.getByRole("button", { name: "Tampilkan semua" }).click();
    for (const id of ten) if ((await box(id).getAttribute("aria-checked")) !== "true") await card(id).click();

    // A refusal keeps the choice and says why; then it saves, with an undo that restores all 38.
    refuse = true;
    await bar.getByRole("button", { name: "Simpan pilihan" }).click();
    await bar.getByText("sedang dinonaktifkan di bank template").waitFor();
    expect(await status.innerText()).toBe(`10 dari ${total} dipilih`);
    refuse = false;
    await bar.getByRole("button", { name: "Simpan pilihan" }).click();
    await page.getByText("10 template aktif di Workspace uji.").waitFor();
    const inBankOrder = templates.filter((row: any) => ten.includes(row.id)).map((row: any) => row.id);
    expect(sent.at(-1)).toEqual(["PUT", "/api/templates/enabled", { templateIds: inBankOrder }]);
    expect(await page.evaluate(() => (window as any).went)).toBe("/templates");
    await page.getByRole("button", { name: "Urungkan" }).click();
    await page.getByText("Pilihan template dikembalikan.").waitFor();
    expect(sent.at(-1)[2]).toEqual({ templateIds: templates.slice(0, 38).map((row: any) => row.id) });
    // Batalkan goes back to what is saved.
    await bar.getByRole("button", { name: "Batalkan" }).click();
    expect(await status.innerText()).toBe(`38 dari ${total} dipilih`);
    expect(await bar.count()).toBe(0);

    for (const [width, dark] of [[768, false], [375, false], [375, true]] as const) {
      await page.setViewportSize({ width, height: 800 });
      await page.goto(`${base}${dark ? "?dark" : ""}`);
      await status.waitFor();
      if (width < 768) {
        // A phone starts with the families as rows: nothing of them is drawn until one is opened.
        expect(await page.getByRole("checkbox").count()).toBe(0);
        const rows = page.getByRole("button", { name: /dari \d+ dipilih/ });
        expect((await page.evaluate(() => document.documentElement.scrollHeight)) / 800).toBeLessThan(2);
        await rows.first().click();
        expect(await page.getByRole("checkbox").count()).toBeGreaterThan(0);
        // What a search finds is open by itself.
        await page.getByRole("searchbox", { name: "Cari template" }).fill(templates[1].name);
        await card(templates[1].id).waitFor();
      }
      await card(templates[1].id).click();
      await bar.waitFor();
      expect([width, dark, await page.evaluate(() => document.documentElement.scrollWidth - document.documentElement.clientWidth)]).toEqual([width, dark, 0]);
      if (shots) { await page.waitForTimeout(800); await page.screenshot({ path: resolve(shots, `pilih-${width}${dark ? "-dark" : ""}.png`) }); }
    }
    expect(errors).toEqual([]);
  } finally {
    await browser.close();
    server.kill();
    for (const file of files) await unlink(file).catch(() => {});
  }
}, 180_000);
