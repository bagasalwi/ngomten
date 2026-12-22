import { expect, test } from "bun:test";
import { createRequire } from "node:module";
import { mkdir, unlink, writeFile } from "node:fs/promises";
import { resolve } from "node:path";
import { EMPTY_BRAND, embeddedFontFile, getBuiltInTemplateDefaults } from "../packages/template-engine/src";
import { openTask } from "./helpers/studio-tasks";
import { viteAliases } from "./helpers/vite-aliases";
const { chromium } = createRequire(new URL("../apps/web/package.json", import.meta.url))("playwright");

/**
 * Cahaya and Arcade in the real photo editor: their own fields, the theme and segment choices, a
 * content page's arrangement and its number. CAHAYA_EDITOR_SHOTS=<dir> keeps screenshots;
 * CAHAYA_EDITOR_PHOTO=<file> shows a photo of yours instead of the plain test picture.
 */
const page = (id: string, position: number, templateSlideType: string, content: Record<string, unknown>, styleOverrides: Record<string, unknown> = {}) => ({ id, outputId: "carousel", position, templateSlideType, content, styleOverrides });
const DESIGNS: Record<string, { templateId: string; mode: string; editorialStyle: unknown; slides: unknown[] }> = {
  kyc: { templateId: "tmpl_cahaya_kyc", mode: "carousel", editorialStyle: (getBuiltInTemplateDefaults("tmpl_cahaya_kyc") as any).editorialStyle, slides: [
    page("s1", 1, "cover", { title: "Kenapa bos terakhir\nselalu Tuhan?", badge: "12", image: "image" }),
    page("s2", 2, "textImage", { heading: "Mau jadi\ndewa", body: "Caranya: menyerap energi satu planet.", source: "Contoh", image: "image" }, { chPage: "bawah" }),
    page("s3", 3, "textImage", { heading: "Yang percaya\ncuma sekitar", body: "Sisanya punya cerita lain." }, { chPage: "angka" }),
    page("s4", 4, "textImage", { heading: "Dewanya\nmanusia", body: "Dan dia bos terakhirnya.", image: "image" }, { chPage: "atas" }),
    page("s5", 5, "closing", { cta: "Ikuti kami" }),
  ] },
  kaca: { templateId: "tmpl_cahaya_berita_kaca", mode: "single", editorialStyle: (getBuiltInTemplateDefaults("tmpl_cahaya_berita_kaca") as any).editorialStyle, slides: [page("s1", 1, "cover", { title: "Judul Game VII\nBagian Kedua", subtitle: "8 April 2027", source: "Switch 2, PS5, PC", image: "image" })] },
  arcade: { templateId: "tmpl_arcade_berita", mode: "single", editorialStyle: (getBuiltInTemplateDefaults("tmpl_arcade_berita") as any).editorialStyle, slides: [page("s1", 1, "cover", { title: "Trilogi\nremake tamat\ntahun depan", subtitle: "Judul Game", source: "Contoh", image: "image" })] },
};
const BRAND = { ...EMPTY_BRAND, name: "Kabarin", instagram: "@kabarin", tiktok: "@kabarin.id" };
const PORT = 3147, NAME = "cahaya-editor-validation";

test("Cahaya and Arcade are edited with their own fields and choices", async () => {
  const root = resolve("apps/web");
  const files: string[] = [];
  const write = async (ext: string, body: string) => { const file = resolve(root, `${NAME}.${ext}`); files.push(file); await writeFile(file, body); };
  await write("vite.ts", `import { defineConfig } from "vite"; import { svelte } from "@sveltejs/vite-plugin-svelte"; import tailwindcss from "@tailwindcss/vite"; export default defineConfig({publicDir:"static",plugins:[tailwindcss(),svelte({configFile:false})],resolve:{alias:${JSON.stringify(viteAliases(root))}},server:{host:"127.0.0.1",port:${PORT},strictPort:true}});`);
  await write("html", `<html><head><meta name="viewport" content="width=device-width,initial-scale=1"></head><body><div id="app"></div><script type="module" src="/${NAME}.ts"></script></body></html>`);
  await write("svelte", `<script lang="ts">
    import CarouselEditor from './src/lib/components/CarouselEditor.svelte';
    let { initial, ...rest }: any = $props();
    let data = $state(initial);
  </script>
  <CarouselEditor bind:data output={data.outputs[0]} {...rest} />`);
  await write("ts", `
    import { mount } from 'svelte';
    import { writable } from 'svelte/store';
    import PhotoPage from './${NAME}.svelte';
    import './src/app.css';
    const params = new URLSearchParams(location.search), designs = ${JSON.stringify(DESIGNS)};
    if (params.has('dark')) document.documentElement.classList.add('dark');
    const context = new Map([[Symbol.for('ngomten.workspace-brand'), writable(${JSON.stringify(BRAND)})]]);
    const target = document.getElementById('app')!;
    const design = designs[params.get('design')!];
    const output = { id: 'carousel', type: 'carousel', templateId: design.templateId, name: 'Uji', status: 'draft', config: { width: 1080, height: 1440, imageMode: design.mode, editorialStyle: design.editorialStyle } };
    const data = { content: { id: 'fixture', title: 'Uji' }, outputs: [output], captions: [], metadata: [], assets: [{ id: 'image', role: 'source', type: 'image', storageKey: 'fixture.svg', originalFilename: 'fixture.svg' }], slides: design.slides };
      mount(PhotoPage, { target, context, props: { initial: data, templates: Object.values(designs).map((d: any) => ({ id: d.templateId, type: 'carousel', isActive: true, name: d.templateId })), onSaveOutputConfig: async () => {}, onSaveTemplateDefault: async () => {} } as any });
  `);
  const server = Bun.spawn([process.execPath, "x", "vite", "--config", `${NAME}.vite.ts`], { cwd: root, stdout: "ignore", stderr: "ignore" });
  const browser = await chromium.launch({ headless: true, ...(process.env.CHROME_PATH ? { executablePath: process.env.CHROME_PATH } : {}), args: ["--no-sandbox"] });
  const errors: string[] = [];
  const shots = process.env.CAHAYA_EDITOR_SHOTS;
  if (shots) await mkdir(shots, { recursive: true });
  const photo = process.env.CAHAYA_EDITOR_PHOTO ? Buffer.from(await Bun.file(process.env.CAHAYA_EDITOR_PHOTO).arrayBuffer()) : null;
  try {
    const base = `http://127.0.0.1:${PORT}/${NAME}.html`;
    for (let attempt = 0; attempt < 80; attempt++) { try { if ((await fetch(base)).ok) break; } catch {} await Bun.sleep(500); }
    const context = await browser.newContext({ viewport: { width: 1440, height: 1000 } });
    const saved: Record<string, { content?: any; styleOverrides?: any }> = {};
    await context.route("**/api/**", (route: any) => {
      const request = route.request(), url = request.url();
      if (url.includes("/api/text-styles")) return route.fulfill({ json: { styles: [] } });
      if (url.includes("/api/storage/")) return photo ? route.fulfill({ contentType: "image/jpeg", body: photo })
        : route.fulfill({ contentType: "image/svg+xml", body: '<svg xmlns="http://www.w3.org/2000/svg" width="1080" height="1350"><rect width="1080" height="1350" fill="#3d5c65"/></svg>' });
      const slide = url.match(/\/slides\/([^/?]+)/)?.[1];
      if (request.method() === "PATCH" && slide) saved[slide] = { ...saved[slide], ...request.postDataJSON() };
      return route.fulfill({ json: { success: true } });
    });
    // The app serves the embedded faces under these names (routes/fonts-cors/embedded).
    const missingFonts: string[] = [];
    await context.route("**/fonts-cors/embedded/*", (route: any) => {
      const name = route.request().url().split("/").pop()!, file = embeddedFontFile(name);
      if (!file) { missingFonts.push(name); return route.fulfill({ status: 404 }); }
      return route.fulfill({ contentType: file.type, headers: { "Access-Control-Allow-Origin": "*" }, body: Buffer.from(file.base64, "base64") });
    });
    const view = await context.newPage();
    view.on("pageerror", (error: Error) => errors.push(error.message));
    const open = async (query: string) => {
      await view.goto(`${base}?${query}`);
      await view.locator(".studio-rail, .studio-bottombar").filter({ visible: true }).first().waitFor({ timeout: 40_000 }).catch((error: Error) => { throw new Error(`${query}: ${error.message}\n${errors.join("\n")}`); });
      await view.waitForTimeout(700);
    };
    const until = async (label: string, read: () => unknown, wanted: unknown) => {
      let now: unknown;
      for (let i = 0; i < 40; i++) { now = await read(); if (JSON.stringify(now) === JSON.stringify(wanted)) break; await view.waitForTimeout(150); }
      expect({ label, now }).toEqual({ label, now: wanted } as any);
    };
    const shot = async (name: string) => { if (shots) { await view.waitForTimeout(300); await view.screenshot({ path: resolve(shots, `${name}.png`) }); } };
    const goTo = async (number: number) => { await view.getByRole("button", { name: `Pilih halaman ${number}`, exact: true }).click(); await view.waitForTimeout(400); };

    // --- A number page: the number is a person's, and the page has no photo to pick ---
    await open("design=kyc");
    await shot("kyc-1-cover");
    await goTo(3);
    await openTask(view, "Teks lain");
    expect(await view.locator("#ch-page").inputValue()).toBe("angka");
    await shot("kyc-3-angka-kosong");
    await view.getByLabel(/^Angka besar/).fill("1%");
    await until("number saved", () => saved.s3?.content?.nkNumber, "1%");
    // Another arrangement of the same page.
    await view.locator("#ch-page").selectOption("bawah");
    await until("arrangement saved", () => saved.s3?.styleOverrides?.chPage, "bawah");
    await view.locator("#ch-page").selectOption("angka");
    await until("and back", () => saved.s3?.styleOverrides?.chPage, "angka");
    await shot("kyc-3-angka");

    // --- Light theme on every page: each keeps its arrangement ---
    await openTask(view, "Warna");
    await view.getByLabel("Tema Cahaya").selectOption("terang");
    await until("theme saved", () => saved.s3?.styleOverrides?.chTheme, "terang");
    await view.getByRole("button", { name: "Terapkan gaya ini ke semua halaman" }).click();
    await until("theme everywhere", () => ["s1", "s2", "s4", "s5"].map((id) => saved[id]?.styleOverrides?.chTheme), ["terang", "terang", "terang", "terang"]);
    expect(["s1", "s2", "s3", "s4", "s5"].map((id) => saved[id]?.styleOverrides?.chPage)).toEqual([undefined, "bawah", "angka", "atas", undefined]);
    await goTo(2);
    // The box behind the page is light too: a dark one shows as a line at the page's edge.
    await until("light behind a light page", () => view.locator(".carousel-preview.preview-host").first().evaluate((el: Element) => getComputedStyle(el).backgroundColor), "rgb(255, 255, 255)");
    await shot("kyc-2-terang");
    await openTask(view, "Kategori");
    await view.getByRole("radio", { name: "Tanya Jawab" }).click();
    await until("segment saved", () => saved.s2?.styleOverrides?.chRubrik, "tanya");
    await shot("kyc-2-rubrik");
    await goTo(5);
    await openTask(view, "Teks lain");
    await shot("kyc-5-penutup");
    await view.getByLabel(/^Akun/).fill("@satu\n@dua");
    await until("accounts saved", () => saved.s5?.content?.handle, "@satu\n@dua");

    // --- Single designs name their own fields ---
    await open("design=kaca");
    await openTask(view, "Teks lain");
    expect(await view.getByLabel("Info utama", { exact: true }).inputValue()).toBe("8 April 2027");
    await shot("kaca");
    await open("design=arcade");
    await openTask(view, "Kategori");
    await view.getByRole("radio", { name: "Versus" }).click();
    await until("Arcade segment saved", () => saved.s1?.styleOverrides?.arRubrik, "versus");
    await shot("arcade");

    // --- Phones and tablets: nothing wider than the screen, dark too ---
    for (const [width, dark] of [[375, false], [768, false], [375, true], [1440, true]] as const) {
      await view.setViewportSize({ width, height: width === 1440 ? 1000 : 812 });
      for (const [query, tasks] of [["design=kyc", ["Warna", "Kategori"]], ["design=arcade", ["Kategori"]]] as const) {
        await open(query + (dark ? "&dark" : ""));
        for (const task of tasks) {
          await openTask(view, task);
          expect({ width, query, task, wide: await view.evaluate(() => document.documentElement.scrollWidth > window.innerWidth) }).toEqual({ width, query, task, wide: false });
          await shot(`${width}${dark ? "-dark" : ""}-${query.replace("design=", "")}-${task}`);
        }
      }
    }
    expect(missingFonts).toEqual([]);
    expect(errors).toEqual([]);
  } finally {
    await browser.close();
    server.kill();
    await server.exited;
    await Promise.all(files.map((file) => unlink(file).catch(() => {})));
  }
}, 600_000);
