import { expect, test } from "bun:test";
import { createRequire } from "node:module";
import { mkdir, readFile, unlink, writeFile } from "node:fs/promises";
import { resolve } from "node:path";
import { viteAliases } from "./helpers/vite-aliases";
const { chromium } = createRequire(new URL("../apps/web/package.json", import.meta.url))("playwright");

/** Template → Ukuran logo: one slider changes the logo in every template's preview, and is saved at once. */
const PORT = 3153, NAME = "template-logo-validation";
const LOGO = '<svg xmlns="http://www.w3.org/2000/svg" width="400" height="160"><rect width="400" height="160" rx="24" fill="#5B21B6"/><text x="200" y="104" font-size="72" font-family="Arial" font-weight="700" text-anchor="middle" fill="#fff">UJI</text></svg>';

test("one size for the logo of every template, with exceptions", async () => {
  const root = resolve("apps/web");
  const seed = JSON.parse(await readFile("packages/database/seeds/templates.json", "utf8")).templates as Array<{ id: string; name: string; type: string }>;
  const pick = ["tmpl_cahaya_berita", "tmpl_classic_white_reels", "tmpl_reels_card", "tmpl_stiker_berita", "tmpl_kutipan_gambar", "tmpl_arcade_berita", "tmpl_highlight_reels", "tmpl_cahaya_reels_cover", "tmpl_music_vinyl", "tmpl_reels_quote", "tmpl_news_split_card", "tmpl_quote_card"];
  const defaults: Record<string, any> = { tmpl_stiker_berita: { editorialStyle: { mkLayout: "berita", mkRubrik: "berita", logoScale: 0.7 } }, tmpl_reels_card: { logoWidth: 220, logoScale: 1 } };
  const templates = pick.map((id) => { const row = seed.find((item) => item.id === id)!; return { id, name: row.name, type: row.type, defaultConfig: defaults[id] || {} }; });
  const data = { size: 1, usage: { tmpl_cahaya_berita: 2 }, templates, without: ["Bincang Kabar"], hasBuilderDesigns: true, kitWithSize: null };
  const files: string[] = [];
  const write = async (ext: string, body: string) => { const file = resolve(root, `${NAME}.${ext}`); files.push(file); await writeFile(file, body); return file; };
  const nav = await write("nav.ts", "export const invalidateAll = async () => {}; export const goto = async (to: string) => { (window as any).went = to; }; export const beforeNavigate = () => {}; export const replaceState = () => {};");
  const stores = await write("stores.ts", `import { writable } from "svelte/store"; import { normalizeBrand } from "@ngomten/template-engine"; const brand = normalizeBrand({ primaryLogoUrl: "/api/storage/branding/uji.svg", instagram: "uji" }, "Workspace uji"); export const navigating = writable(null); export const page = writable({ data: { brand, workspace: { id: "ws_uji", name: "Workspace uji", slug: "uji" } }, url: new URL("http://localhost/templates/logo"), state: {} });`);
  await write("vite.ts", `import { defineConfig } from "vite"; import { svelte } from "@sveltejs/vite-plugin-svelte"; import tailwindcss from "@tailwindcss/vite"; export default defineConfig({publicDir:"static",plugins:[tailwindcss(),svelte({configFile:false})],resolve:{alias:{...${JSON.stringify(viteAliases(root))},"$app/navigation":${JSON.stringify(nav)},"$app/stores":${JSON.stringify(stores)}}},server:{host:"127.0.0.1",port:${PORT},strictPort:true}});`);
  await write("svelte", `<script lang="ts">import Page from './src/routes/templates/logo/+page.svelte'; import { provideWorkspaceBrand } from './src/lib/workspace-brand'; import { normalizeBrand } from '@ngomten/template-engine'; import { Toaster } from './src/lib/components/ui/sonner/index.js'; provideWorkspaceBrand(normalizeBrand({ primaryLogoUrl: '/api/storage/branding/uji.svg', instagram: 'uji' }, 'Workspace uji')); const data = ${JSON.stringify(data)} as any;</script><Toaster /><Page {data} />`);
  await write("ts", `import { mount } from 'svelte'; import App from './${NAME}.svelte'; import './src/app.css'; if (new URLSearchParams(location.search).has('dark')) document.documentElement.classList.add('dark'); mount(App, { target: document.getElementById('app')! });`);
  await write("html", `<html><head><meta name="viewport" content="width=device-width,initial-scale=1"></head><body class="bg-canvas p-4"><div id="app"></div><script type="module" src="/${NAME}.ts"></script></body></html>`);
  const server = Bun.spawn([process.execPath, "x", "vite", "--config", `${NAME}.vite.ts`], { cwd: root, stdout: "ignore", stderr: "ignore" });
  const browser = await chromium.launch({ headless: true, ...(process.env.CHROME_PATH ? { executablePath: process.env.CHROME_PATH } : {}), args: ["--no-sandbox"] });
  const shots = process.env.LOGO_SHOTS;
  if (shots) await mkdir(shots, { recursive: true });
  try {
    const base = `http://127.0.0.1:${PORT}/${NAME}.html`;
    for (let attempt = 0; attempt < 80; attempt++) { try { if ((await fetch(base)).ok) break; } catch {} await Bun.sleep(500); }
    const errors: string[] = [], sent: any[] = [];
    let refuse = false;
    const page = await browser.newPage({ viewport: { width: 1440, height: 2400 } });
    page.on("pageerror", (error: Error) => errors.push(error.message));
    await page.route("**/api/**", (route: any) => {
      if (route.request().url().includes("/branding/")) return route.fulfill({ contentType: "image/svg+xml", body: LOGO, headers: { "access-control-allow-origin": "*" } });
      sent.push([route.request().method(), new URL(route.request().url()).pathname, route.request().postDataJSON()]);
      return refuse ? route.fulfill({ status: 400, json: { error: "Ukuran logo harus 50% sampai 150%." } }) : route.fulfill({ json: {} });
    });
    await page.goto(base);
    const bar = page.getByRole("region", { name: "Simpan ukuran logo" }), count = page.getByRole("status").filter({ hasText: "ikut ukuran umum" });
    const card = (id: string) => page.getByTestId(`logo-${id}`), own = (id: string) => card(id).getByRole("switch");
    const typed = page.getByRole("textbox", { name: "Ukuran logo semua template, angka" });
    await count.waitFor({ timeout: 40_000 }).catch((error: Error) => { throw new Error(`${error.message}\n${errors.join("\n")}`); });
    // The two that saved a size keep it and say so.
    expect(await count.innerText()).toBe("10 template ikut ukuran umum, 2 punya ukuran sendiri dan tidak ikut berubah.");
    expect(await own("tmpl_stiker_berita").isChecked()).toBe(true);
    expect(await card("tmpl_stiker_berita").getByRole("textbox").inputValue()).toBe("70");
    expect(await own("tmpl_cahaya_berita").isChecked()).toBe(false);
    expect(await bar.count()).toBe(0);

    /** Height of the logo as drawn in a card's preview document (1080 wide). */
    const logoHeight = async (id: string) => {
      const frame = await (await card(id).locator("iframe").first().elementHandle())!.contentFrame();
      return frame!.evaluate(() => Math.max(...[...document.querySelectorAll("img")].filter((img) => img.src.includes("uji.svg")).map((img) => Math.round(img.getBoundingClientRect().height * 10) / 10)));
    };
    const measured = ["tmpl_cahaya_berita", "tmpl_classic_white_reels", "tmpl_stiker_berita", "tmpl_reels_card", "tmpl_kutipan_gambar", "tmpl_highlight_reels", "tmpl_music_vinyl"];
    const heights = async () => Object.fromEntries(await Promise.all(measured.map(async (id) => [id, await logoHeight(id)] as const)));
    await card("tmpl_reels_quote").locator("iframe").waitFor();
    await page.waitForTimeout(1500);
    const before = await heights();
    if (shots) await page.screenshot({ path: resolve(shots, "logo-100.png") });
    await typed.fill("85");
    await typed.press("Enter");
    await bar.waitFor();
    expect(await bar.innerText()).toContain("Ukuran umum 85% · belum disimpan");
    expect(await card("tmpl_cahaya_berita").innerText()).toContain("Ikut ukuran umum, 85%");
    await page.waitForTimeout(1500);
    const after = await heights();
    for (const id of measured) {
      const share = after[id] / before[id];
      const expected = ["tmpl_stiker_berita", "tmpl_reels_card"].includes(id) ? 1 : 0.85;
      expect([id, Math.abs(share - expected) < 0.025, before[id], after[id]]).toEqual([id, true, before[id], after[id]]);
    }
    if (shots) await page.screenshot({ path: resolve(shots, "logo-85.png") });

    // One goes its own way, one follows again.
    await own("tmpl_classic_white_reels").click();
    const cw = card("tmpl_classic_white_reels").getByRole("textbox");
    expect(await cw.inputValue()).toBe("85");
    await cw.fill("100");
    await cw.press("Enter");
    await own("tmpl_stiker_berita").click();
    expect(await bar.innerText()).toContain("Ukuran umum 85% · 2 template diubah sendiri · belum disimpan");

    // Refused: the reason in the bar, nothing lost.
    refuse = true;
    await page.getByRole("button", { name: "Simpan ukuran" }).click();
    await page.getByRole("alert").filter({ hasText: "50% sampai 150%" }).waitFor();
    refuse = false;
    await page.getByRole("button", { name: "Simpan ukuran" }).click();
    await page.waitForFunction(() => (window as any).went === "/templates");
    expect(sent.at(-1)).toEqual(["PUT", "/api/templates/logo-size", { size: 0.85, own: { tmpl_classic_white_reels: 1, tmpl_stiker_berita: null } }]);
    await page.getByRole("button", { name: "Urungkan" }).click();
    await page.getByText("Ukuran logo dikembalikan.").waitFor();
    expect(sent.at(-1)).toEqual(["PUT", "/api/templates/logo-size", { size: 1, own: { tmpl_classic_white_reels: null, tmpl_stiker_berita: 0.7 } }]);

    // Batalkan puts the page back; the filter; everything back to the shared size.
    await page.getByRole("button", { name: "Batalkan" }).click();
    expect(await bar.count()).toBe(0);
    await page.getByRole("group", { name: "Filter ukuran" }).or(page.getByLabel("Filter ukuran")).first().getByText("Ukuran sendiri").click();
    expect(await page.locator("[data-testid^=logo-tmpl]").count()).toBe(2);
    await page.getByRole("button", { name: "Ikutkan semua ke ukuran umum" }).click();
    expect(await count.innerText()).toBe("12 template ikut ukuran umum.");

    for (const [width, dark] of [[768, false], [375, false], [375, true]] as const) {
      await page.setViewportSize({ width, height: 900 });
      await page.goto(`${base}${dark ? "?dark" : ""}`);
      await count.waitFor();
      await typed.fill("85");
      await typed.press("Enter");
      await bar.waitFor();
      expect([width, dark, await page.evaluate(() => document.documentElement.scrollWidth - document.documentElement.clientWidth)]).toEqual([width, dark, 0]);
      if (shots) { await page.waitForTimeout(800); await page.screenshot({ path: resolve(shots, `logo-${width}${dark ? "-dark" : ""}.png`) }); }
    }
    expect(errors).toEqual([]);
  } finally {
    await browser.close();
    server.kill();
    for (const file of files) await unlink(file).catch(() => {});
  }
}, 120_000);
