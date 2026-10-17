import { expect, test } from "bun:test";
import { createRequire } from "node:module";
import { mkdir, unlink, writeFile } from "node:fs/promises";
import { tmpdir } from "node:os";
import { resolve } from "node:path";
import { MOKULTUR } from "./helpers/mokultur-brand";
const { chromium } = createRequire(new URL("../apps/web/package.json", import.meta.url))("playwright");

// Screenshots go to BRAND_KIT_SCREENSHOTS when set (evidence), otherwise to the temp dir.
const shots = process.env.BRAND_KIT_SCREENSHOTS || resolve(tmpdir(), "brand-kit-validation");
const PORT = 3141;

test("Brand kit page manages kits and editors apply them with one undo", async () => {
  const root = resolve("apps/web"), prefix = "brandkit-validation";
  const files: string[] = [];
  const write = async (name: string, body: string) => { const file = resolve(root, `${prefix}.${name}`); files.push(file); await writeFile(file, body); };
  const mokultur = { accent: "#AD171C", ink: "#000000", background: "#FFFFFF", mutedText: "#475569", categoryBackground: "#F1FF32", categoryText: "#000000", categoryRadius: 8, headlineFont: "inter", bodyFont: "inter", logo: { variant: "dual" }, footer: { type: "official-socials", text: "@mokultur" } };
  const ngobrolin = { accent: "#F1FF32", ink: "#FAF4E3", background: "#1B1A2E", mutedText: "#C9C3B4", categoryBackground: "#E4572E", categoryText: "#FFFFFF", categoryRadius: 20, headlineFont: "georgia", bodyFont: "arial", logo: { variant: "ngobrolin", position: "left" }, footer: { type: "text", text: "@ngobrolinkultur", align: "left" } };
  let kits: any[] = [
    { id: "bk_mokultur", name: "Mokultur", isDefault: true, config: mokultur },
    { id: "bk_ngobrolin", name: "Ngobrolin Kultur", isDefault: false, config: ngobrolin },
  ];
  const slides = [{ id: "slide-1", outputId: "carousel", position: 1, templateSlideType: "cover", content: { title: "Cerita di balik **layar**", badge: "FILM", image: "image", source: "© Studio" }, styleOverrides: { headline: { fontSize: 72, color: "#000000" } } }];
  const carouselOutput = { id: "carousel", type: "carousel", templateId: "tmpl_mokultur_white_images", name: "Carousel", status: "draft", config: { imageMode: "carousel", editorialStyle: {} } };
  await write("nav.ts", "export const invalidateAll = async () => { await (window as any).__refresh?.(); }; export const goto = async () => {};");
  await write("stores.ts", 'import { writable } from "svelte/store"; export const navigating = writable(null); export const page = writable({data:{user:{role:"admin",name:"Admin"},workspaceRole:"admin",workspace:{id:"ws_mokultur",name:"Mokultur",slug:"mokultur"}},url:new URL("http://localhost/templates/brand-kits")});');
  await write("svelte", `<script lang="ts">
    import Layout from './src/routes/+layout.svelte'; import BrandKits from './src/routes/templates/brand-kits/+page.svelte'; import Catalog from './src/routes/templates/+page.svelte';
    import CanvaEditor from './src/lib/components/CanvaEditor.svelte'; import CarouselEditor from './src/lib/components/CarouselEditor.svelte'; import EasyImageEditor from './src/lib/components/EasyImageEditor.svelte';
    const mode = new URLSearchParams(location.search).get('mode');
    let data = { slides: ${JSON.stringify(slides)}, assets: [{ id: 'image', role: 'source', type: 'image', storageKey: 'fixture.svg', originalFilename: 'fixture.svg' }], outputs: [], captions: [] };
    let output = ${JSON.stringify(carouselOutput)};
    (window as any).__refresh = async () => { output = await (await fetch('/api/test/output')).json(); };
    const saveOutput = async (config: any) => { await fetch('/api/outputs/carousel', { method: 'PATCH', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ config }) }); await (window as any).__refresh(); };
  </script>
  <Layout data={{user:{role:"admin",username:"admin"},brand:${JSON.stringify(MOKULTUR)}}}>
  {#if mode === 'page'}<BrandKits data={{ kits: ${JSON.stringify(kits)}, loadError: '', brandKit: ${JSON.stringify(mokultur)} }} />
  {:else if mode === 'catalog'}<Catalog data={{templates:[]}} />
  {:else if mode === 'video'}<CanvaEditor content={{id:'fixture',title:'Cerita'}} output={{id:'video',type:'video',templateId:'tmpl_mokultur_reels_card',config:{layoutStyle:'mokultur-reels-card',headline:'Cerita di balik layar',category:'Film, Anime',source:'© Studio',mediaAssetId:'image'}}} assets={data.assets} onSave={async (config) => { (window as any).saved = structuredClone(config); }} onRender={async () => {}} />
  {:else if mode === 'easy'}<EasyImageEditor bind:data output={{id:'carousel',contentId:'fixture',type:'carousel',templateId:'tmpl_mokultur_single_image',config:{editorMode:'easy',editorialStyle:{headline:{fontSize:64}}}}} />
  {:else}<CarouselEditor bind:data {output} templates={[]} onSaveOutputConfig={saveOutput} onSaveTemplateDefault={async () => {}} />{/if}
  </Layout>`);
  await write("ts", `import { mount } from 'svelte'; import App from './${prefix}.svelte'; import './src/app.css'; mount(App, {target:document.getElementById('app')!});`);
  await write("html", `<html><head><meta name="viewport" content="width=device-width,initial-scale=1"></head><body><div id="app"></div><script type="module" src="/${prefix}.ts"></script></body></html>`);
  await write("vite.ts", `import {defineConfig} from 'vite'; import {svelte} from '@sveltejs/vite-plugin-svelte'; import tailwindcss from '@tailwindcss/vite'; export default defineConfig({publicDir:'static', plugins:[tailwindcss(),svelte({configFile:false})],resolve:{alias:{'$lib':${JSON.stringify(resolve(root, "src/lib"))},'$app/navigation':${JSON.stringify(resolve(root, `${prefix}.nav.ts`))},'$app/stores':${JSON.stringify(resolve(root, `${prefix}.stores.ts`))}}},server:{host:'127.0.0.1',port:${PORT},strictPort:true}});`);
  const server = Bun.spawn([process.execPath, "x", "vite", "--config", `${prefix}.vite.ts`], { cwd: root, stdout: "ignore", stderr: "ignore" });
  const browser = await chromium.launch({ headless: true, ...(process.env.CHROME_PATH ? { executablePath: process.env.CHROME_PATH } : {}), args: ["--no-sandbox"] });
  const errors: string[] = [];
  const writes: any[] = [];
  let output: any = structuredClone(carouselOutput);
  let slideState: any[] = structuredClone(slides);
  try {
    await mkdir(shots, { recursive: true });
    for (let i = 0; i < 60; i++) { try { if ((await fetch(`http://localhost:${PORT}/${prefix}.html`)).ok) break; } catch {} await Bun.sleep(500); }
    const page = await browser.newPage({ viewport: { width: 1440, height: 1000 } });
    page.on("pageerror", (e: Error) => errors.push(e.message));
    page.on("dialog", (dialog: any) => dialog.accept());
    await page.route("**/api/**", async (route: any) => {
      const req = route.request(), url = new URL(req.url());
      if (url.pathname.includes("/storage/")) return route.fulfill({ contentType: "image/svg+xml", body: '<svg xmlns="http://www.w3.org/2000/svg" width="1080" height="1350"><rect width="1080" height="1350" fill="#3d5c65"/><circle cx="540" cy="500" r="280" fill="#bd9b74"/></svg>' });
      if (url.pathname === "/api/brand-kits" && req.method() === "GET") return route.fulfill({ json: { kits } });
      if (url.pathname === "/api/brand-kits" && req.method() === "POST") {
        const body = req.postDataJSON(); writes.push(["POST", body]);
        const kit = { id: `bk_${kits.length + 1}`, name: body.name, isDefault: !!body.isDefault, config: body.config };
        kits = [...kits.map((k) => body.isDefault ? { ...k, isDefault: false } : k), kit];
        return route.fulfill({ status: 201, json: { kit } });
      }
      if (url.pathname.startsWith("/api/brand-kits/")) {
        const id = url.pathname.split("/").pop();
        if (req.method() === "DELETE") { writes.push(["DELETE", id]); kits = kits.filter((k) => k.id !== id); return route.fulfill({ json: { success: true } }); }
        const body = req.postDataJSON(); writes.push(["PATCH", id, body]);
        kits = kits.map((k) => k.id === id ? { ...k, ...body } : body.isDefault ? { ...k, isDefault: false } : k);
        return route.fulfill({ json: { kit: kits.find((k) => k.id === id) } });
      }
      if (url.pathname === "/api/outputs/carousel") { output = { ...output, config: req.postDataJSON().config }; return route.fulfill({ json: { success: true } }); }
      if (url.pathname === "/api/test/output") return route.fulfill({ json: output });
      if (url.pathname.startsWith("/api/slides/")) { const id = url.pathname.split("/").pop(); const body = req.postDataJSON(); slideState = slideState.map((s) => s.id === id ? { ...s, ...body } : s); writes.push(["SLIDE", id, body]); return route.fulfill({ json: { success: true } }); }
      return route.fulfill({ json: {} });
    });
    const go = async (mode: string) => { await page.goto(`http://localhost:${PORT}/${prefix}.html?mode=${mode}`); };

    // Templates header links to the brand kit page.
    await go("catalog");
    expect(await page.getByRole("link", { name: "Brand kit" }).getAttribute("href")).toBe("/templates/brand-kits");

    // --- Brand kit page ---
    await go("page");
    await page.getByRole("heading", { name: "Brand kit", exact: true }).waitFor();
    expect(await page.locator("article.card").count()).toBe(2);
    expect(await page.locator("article.card").first().textContent()).toContain("Default");
    await page.screenshot({ path: `${shots}/brand-kit-page-1440.png`, fullPage: true });
    await page.getByRole("button", { name: "Buat dari brand workspace" }).first().click();
    const editor = page.getByRole("dialog", { name: "Brand kit baru" });
    await editor.waitFor();
    expect(await editor.getByLabel("Nama").inputValue()).toBe("Mokultur");
    await editor.getByLabel("Nama").fill("Kampanye Anime");
    await editor.getByLabel("Kode latar kategori").fill("#7c3aed");
    await editor.getByLabel("Kode teks kategori").fill("ffffff");
    await editor.getByLabel("Font judul").selectOption("barlow-condensed");
    await editor.getByLabel("Jenis footer").selectOption("text");
    await editor.getByLabel("Teks footer").fill("@animekultur");
    await editor.frameLocator("iframe").locator("h1").waitFor();
    await page.waitForTimeout(300);
    await editor.locator(".modal-body").evaluate((el: HTMLElement) => { el.scrollTop = 0; });
    await page.screenshot({ path: `${shots}/brand-kit-editor-1440.png` });
    await editor.getByRole("button", { name: "Simpan brand kit" }).click();
    await page.getByText("Brand kit “Kampanye Anime” dibuat.").waitFor();
    const created = writes.find((w) => w[0] === "POST")[1];
    expect(created).toMatchObject({ name: "Kampanye Anime", isDefault: false, config: { categoryBackground: "#7C3AED", categoryText: "#FFFFFF", headlineFont: "barlow-condensed", footer: { type: "text", text: "@animekultur" } } });
    expect(await page.locator("article.card").count()).toBe(3);
    await page.getByRole("article", { name: "Brand kit Ngobrolin Kultur" }).getByRole("button", { name: "Jadikan default" }).click();
    await page.getByText("“Ngobrolin Kultur” sekarang brand kit default.").waitFor();
    expect(await page.locator("article.card").first().getAttribute("aria-label")).toBe("Brand kit Ngobrolin Kultur");
    await page.getByRole("button", { name: "Hapus brand kit Kampanye Anime" }).click();
    await page.getByRole("dialog", { name: "Hapus brand kit?" }).getByRole("button", { name: "Hapus", exact: true }).click();
    await page.getByText("Brand kit “Kampanye Anime” dihapus.").waitFor();
    expect(writes.map((w) => w[0])).toEqual(["POST", "PATCH", "DELETE"]);
    await page.setViewportSize({ width: 375, height: 812 });
    await page.waitForTimeout(200);
    expect(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth)).toBe(true);
    await page.screenshot({ path: `${shots}/brand-kit-page-375.png`, fullPage: true });
    await page.getByRole("button", { name: "Ubah" }).first().click();
    await page.getByRole("dialog", { name: "Ubah brand kit" }).waitFor();
    await page.waitForTimeout(300);
    expect(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth)).toBe(true);
    await page.screenshot({ path: `${shots}/brand-kit-editor-375.png` });
    await page.setViewportSize({ width: 1440, height: 1000 });

    // --- Reels editor: apply, content untouched, undo once ---
    kits = [{ id: "bk_mokultur", name: "Mokultur", isDefault: false, config: mokultur }, { id: "bk_ngobrolin", name: "Ngobrolin Kultur", isDefault: true, config: ngobrolin }];
    await go("video");
    await page.getByRole("button", { name: "Opsi studio reels" }).click();
    await page.getByRole("menuitem", { name: "Terapkan brand kit…" }).click();
    const picker = page.getByRole("dialog", { name: "Terapkan brand kit" });
    await picker.getByRole("button", { name: /Ngobrolin Kultur/ }).waitFor();
    expect(await picker.getByRole("button", { name: /Ngobrolin Kultur/ }).getAttribute("aria-pressed")).toBe("true");
    await page.waitForTimeout(200);
    await page.screenshot({ path: `${shots}/apply-dialog-reels-1440.png` });
    await picker.getByRole("button", { name: "Terapkan", exact: true }).click();
    await page.getByText("Brand kit “Ngobrolin Kultur” diterapkan.").waitFor();
    await page.waitForFunction(() => (window as any).saved?.categoryBg === "#E4572E");
    const saved = await page.evaluate(() => (window as any).saved);
    expect(saved).toMatchObject({ categoryBg: "#E4572E", categoryColor: "#FFFFFF", headlineColor: "#FAF4E3", cardBg: "#1B1A2E", badgeRadius: 20, headlineFont: "Georgia", subtitleFont: "Arial", logoType: "ngobrolin", logoPosition: "left", footerType: "text", watermark: "@ngobrolinkultur", footerAlign: "left", headline: "Cerita di balik layar", category: "Film, Anime", source: "© Studio", mediaAssetId: "image" });
    await page.screenshot({ path: `${shots}/apply-result-reels-1440.png` });
    await page.getByRole("button", { name: "Urungkan" }).click();
    await page.getByText("Brand kit diurungkan. Gaya sebelumnya dikembalikan.").waitFor();
    await page.waitForFunction(() => (window as any).saved?.categoryBg === "#F1FF32");
    const undone = await page.evaluate(() => (window as any).saved);
    expect(undone).toMatchObject({ categoryBg: "#F1FF32", headlineColor: "#000000", logoType: "dual", footerType: "official-socials", headline: "Cerita di balik layar" });
    expect(await page.getByRole("button", { name: "Urungkan" }).count()).toBe(0);

    // --- Carousel editor: output editorialStyle and styled pages ---
    await go("carousel");
    await page.locator(".carousel-preview iframe").waitFor();
    await page.getByRole("button", { name: "Opsi carousel" }).click();
    await page.getByRole("menuitem", { name: "Terapkan brand kit…" }).click();
    await page.getByRole("dialog", { name: "Terapkan brand kit" }).getByRole("button", { name: /^Mokultur/ }).click();
    await page.waitForTimeout(150);
    await page.screenshot({ path: `${shots}/apply-dialog-carousel-1440.png` });
    await page.getByRole("dialog", { name: "Terapkan brand kit" }).getByRole("button", { name: "Terapkan", exact: true }).click();
    await page.getByText("Brand kit “Mokultur” diterapkan.").waitFor();
    expect(output.config.editorialStyle).toMatchObject({ backgroundColor: "#FFFFFF", headline: { color: "#000000", fontFamily: "inter" }, category: { backgroundColor: "#F1FF32", backgroundRadius: 8 }, footerType: "official-socials" });
    expect(output.config.imageMode).toBe("carousel");
    expect(slideState[0].styleOverrides.headline).toMatchObject({ fontSize: 72, color: "#000000", emphasisColor: "#AD171C" });
    expect(slideState[0].content.title).toBe("Cerita di balik **layar**");
    await page.getByRole("button", { name: "Urungkan" }).click();
    await page.getByText("Brand kit diurungkan. Gaya sebelumnya dikembalikan.").waitFor();
    expect(output.config.editorialStyle).toEqual({});
    expect(slideState[0].styleOverrides).toEqual({ headline: { fontSize: 72, color: "#000000" } });

    // --- Easy editor: menu in the preview header ---
    await go("easy");
    await page.getByRole("button", { name: "Opsi gambar" }).click();
    await page.getByRole("menuitem", { name: "Terapkan brand kit…" }).click();
    await page.getByRole("dialog", { name: "Terapkan brand kit" }).getByRole("button", { name: "Terapkan", exact: true }).click();
    await page.getByText("Brand kit “Ngobrolin Kultur” diterapkan.").waitFor();
    await page.waitForFunction(() => true);
    await page.waitForTimeout(300);
    const easyWrite = writes.filter((w) => w[0] === "SLIDE").at(-1);
    expect(easyWrite[2].styleOverrides).toMatchObject({ backgroundColor: "#1B1A2E", logoVariant: "ngobrolin", headline: { fontSize: 72, color: "#FAF4E3", fontFamily: "georgia" }, byline: { color: "#C9C3B4" } });
    await page.setViewportSize({ width: 375, height: 812 });
    await page.getByRole("button", { name: "Opsi gambar" }).click();
    await page.getByRole("menuitem", { name: "Terapkan brand kit…" }).click();
    await page.getByRole("dialog", { name: "Terapkan brand kit" }).getByRole("button", { name: /Ngobrolin Kultur/ }).waitFor();
    await page.waitForTimeout(300);
    await page.screenshot({ path: `${shots}/apply-dialog-easy-375.png` });
    expect(errors).toEqual([]);
  } finally { await browser.close(); server.kill(); await Promise.all(files.map((file) => unlink(file))); }
}, 180000);
