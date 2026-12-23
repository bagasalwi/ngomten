import { afterAll, beforeAll, expect, test } from "bun:test";
import { createRequire } from "node:module";
import { unlink, writeFile } from "node:fs/promises";
import { resolve } from "node:path";
import { makeLayer } from "../packages/template-engine/src";
import { openTask } from "./helpers/studio-tasks";
import { viteAliases } from "./helpers/vite-aliases";
const { chromium } = createRequire(new URL("../apps/web/package.json", import.meta.url))("playwright");

/**
 * Ctrl+Z in the real photo editor: a page added, copied, moved or removed goes back and forward
 * again, so does whatever else changes a page (a pasted picture, one source on every page, a brand
 * kit, a builder design's elements), and a step the server refuses is kept instead of lost. The
 * server here does what contentEngine does with pages (add or copy after a page, close the gaps).
 */
type Page = { id: string; outputId: string; position: number; templateSlideType: string; content: Record<string, any>; styleOverrides: Record<string, any> };
const PORT = 3164, NAME = "page-undo-validation";
const root = resolve("apps/web"), files: string[] = [];
const base = `http://127.0.0.1:${PORT}/${NAME}.html`;
let server: any, browser: any;

beforeAll(async () => {
  const write = async (ext: string, body: string) => { const file = resolve(root, `${NAME}.${ext}`); files.push(file); await writeFile(file, body); return file; };
  const nav = await write("nav.ts", "export const invalidateAll = async () => { await (window as any).__refresh?.(); }; export const invalidate = invalidateAll; export const goto = async () => {}; export const replaceState = () => {}; export const pushState = () => {}; export const beforeNavigate = () => {}; export const afterNavigate = () => {}; export const onNavigate = () => {}; export const preloadData = async () => {};");
  const alias = { ...viteAliases(root), "$app/navigation": nav };
  await write("vite.ts", `import { defineConfig } from "vite"; import { svelte } from "@sveltejs/vite-plugin-svelte"; import tailwindcss from "@tailwindcss/vite"; export default defineConfig({publicDir:"static",plugins:[tailwindcss(),svelte({configFile:false})],resolve:{alias:${JSON.stringify(alias)}},server:{host:"127.0.0.1",port:${PORT},strictPort:true}});`);
  await write("html", `<html><head><meta name="viewport" content="width=device-width,initial-scale=1"></head><body><div id="app"></div><script type="module" src="/${NAME}.ts"></script></body></html>`);
  await write("svelte", `<script lang="ts">
    import CarouselEditor from './src/lib/components/CarouselEditor.svelte';
    import { Toaster } from '$lib/components/ui/sonner';
    let { initial }: any = $props();
    let data = $state(initial);
    (window as any).__refresh = async () => { data = await (await fetch('/api/content/fixture')).json(); };
    const save = async (config: any, templateId?: string, name?: string) => {
      const response = await fetch('/api/outputs/carousel', { method: 'PATCH', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ config, ...(templateId ? { templateId } : {}), ...(name ? { name } : {}) }) });
      if (!response.ok) throw new Error('Gagal menyimpan');
      data = { ...data, outputs: data.outputs.map((item: any) => ({ ...item, config, ...(templateId ? { templateId } : {}), ...(name ? { name } : {}) })) };
    };
  </script>
  <CarouselEditor bind:data output={data.outputs[0]} templates={data.templates} layerTemplates={data.layerTemplates} articleSource={data.articleSource} onSaveOutputConfig={save} onSaveTemplateDefault={async () => {}} />
  <Toaster />`);
  await write("ts", `
    import { mount } from 'svelte'; import { readable } from 'svelte/store'; import CanvaEditor from './src/lib/components/CanvaEditor.svelte'; import PhotoPage from './${NAME}.svelte'; import { EDITOR_CHROME_CONTEXT } from './src/lib/editor-layout'; import './src/app.css';
    const context = new Map<any, any>([[EDITOR_CHROME_CONTEXT, readable({ backHref: '#', title: 'Uji', items: [] })]]);
    const target = document.getElementById('app')!, reel = new URLSearchParams(location.search).get('reel');
    if (reel) {
      const { doc, templates } = JSON.parse(reel);
      const config = { layoutStyle: 'layers-reel', headline: 'Judul uji', category: 'UJI', source: 'Uji', mediaAssetId: 'v', layerTemplateId: 'lt', layerTemplateName: 'Desain uji', layerDoc: doc, layerDocEdited: true, aspectRatio: '9:16' };
      (window as any).saves = [];
      mount(CanvaEditor, { target, context, props: { content: { id: 'fixture', title: 'Uji' }, output: { id: 'out', type: 'video', templateId: 'tmpl_layers_reel', config }, templates, captions: [], layerTemplates: [{ id: 'lt', name: 'Desain uji', doc: { ...doc, background: '#FFFFFF' } }],
        assets: [{ id: 'v', contentId: 'fixture', storageKey: 'v.mp4', type: 'video', width: 640, height: 360, duration: 8, originalFilename: 'uji.mp4' }], onSave: async (config: any, templateId: string) => { (window as any).saves.push([templateId, config]); }, onRender: async () => {} } as any });
    } else fetch('/api/content/fixture').then((response) => response.json()).then((initial) => mount(PhotoPage, { target, context, props: { initial } }));
  `);
  server = Bun.spawn([process.execPath, "x", "vite", "--config", `${NAME}.vite.ts`], { cwd: root, stdout: "ignore", stderr: "ignore" });
  browser = await chromium.launch({ headless: true, ...(process.env.CHROME_PATH ? { executablePath: process.env.CHROME_PATH } : {}), args: ["--no-sandbox"] });
  for (let attempt = 0; attempt < 80; attempt++) { try { if ((await fetch(base)).ok) break; } catch {} await Bun.sleep(500); }
}, 60_000);
afterAll(async () => { await browser?.close(); server?.kill(); for (const file of files) await unlink(file).catch(() => {}); });

const LOOK = { headline: { fontSize: 84, autoFit: false }, backgroundColor: "#F2EDE3" };
const make = (id: string, position: number, templateSlideType: string, content: object, styleOverrides: object = {}): Page => ({ id, outputId: "carousel", position, templateSlideType, content: content as any, styleOverrides: styleOverrides as any });
const FOUR = () => [
  make("s1", 1, "cover", { title: "Satu", badge: "FILM", subtitle: "Pembuka", image: "" }),
  make("s2", 2, "textImage", { heading: "Dua", body: "Isi dua.", image: "" }, LOOK),
  make("s3", 3, "textImage", { heading: "Tiga", body: "Isi tiga.", image: "" }),
  make("s4", 4, "textImage", { heading: "Empat", body: "Isi empat.", image: "" }),
];
/** `slow`: how long the server takes to remove a page. */
async function open({ pages = FOUR(), templateId = "tmpl_classic_white_images", config = {}, extra = {}, slow = 0 }: { pages?: Page[]; templateId?: string; config?: object; extra?: object; slow?: number } = {}) {
  let made = 0;
  const output = { id: "carousel", contentId: "fixture", type: "carousel", templateId, name: "Carousel", status: "draft", config: { imageMode: "carousel", ...config } as any };
  const kits = [{ id: "bk", name: "Kit uji", isDefault: true, config: { accent: "#F1FF32", ink: "#FAF4E3", background: "#1B1A2E", mutedText: "#C9C3B4", categoryBackground: "#E4572E", categoryText: "#FFFFFF", categoryRadius: 20, headlineFont: "georgia", bodyFont: "arial", logo: { variant: "dual" }, footer: { type: "text", text: "@uji", align: "left" } } }];
  const inOrder = () => [...pages].sort((a, b) => a.position - b.position);
  const close = () => inOrder().forEach((page, index) => { page.position = index + 1; });
  /** Requests the server turns down: `refused` once each (the first that matches), `down` for as long as they are listed. */
  const refused: string[] = [], down: string[] = [], errors: string[] = [];
  const context = await browser.newContext({ viewport: { width: 1440, height: 1000 } });
  const page = await context.newPage();
  page.setDefaultTimeout(8_000);
  page.on("pageerror", (error: Error) => errors.push(error.message));
  await page.route("**/api/**", async (route: any) => {
    const request = route.request(), method = request.method(), path = new URL(request.url()).pathname;
    const no = refused.findIndex((entry) => new RegExp(entry).test(`${method} ${path}`));
    if (no >= 0) refused.splice(no, 1);
    if (no >= 0 || down.some((entry) => new RegExp(entry).test(`${method} ${path}`))) return route.fulfill({ status: 500, json: { error: "Server sibuk." } });
    const body = String(request.headers()["content-type"]).includes("json") ? request.postDataJSON() : {};
    const id = path.split("/")[3];
    if (path.startsWith("/api/storage/")) return route.fulfill({ contentType: "image/svg+xml", body: '<svg xmlns="http://www.w3.org/2000/svg" width="1080" height="1350"/>' });
    if (path === "/api/outputs/carousel" && method === "PATCH") { Object.assign(output, body); return route.fulfill({ json: { success: true } }); }
    if (path.endsWith("/slides/reorder")) { body.slideIds.forEach((item: string, index: number) => { const found = pages.find((one) => one.id === item); if (found) found.position = index + 1; }); return route.fulfill({ json: { success: true } }); }
    if (path === "/api/outputs/carousel/slides") {
      const at = body.insertAfterSlideId ? inOrder().findIndex((one) => one.id === body.insertAfterSlideId) + 1 : body.restore ? 0 : pages.length;
      if (body.insertAfterSlideId && at === 0) return route.fulfill({ status: 500, json: { message: "Slide tujuan tidak ditemukan." } });
      for (const one of pages) if (one.position > at) one.position += 1;
      const slide = make(`new-${++made}`, at + 1, body.templateSlideType, { ...body.content }, body.styleOverrides ?? {});
      pages.push(slide);
      return route.fulfill({ status: 201, json: { slide } });
    }
    if (path.endsWith("/duplicate")) {
      const at = inOrder().findIndex((one) => one.id === (body.insertAfterSlideId ?? id)) + 1;
      for (const one of pages) if (one.position > at) one.position += 1;
      const slide = { ...structuredClone(pages.find((one) => one.id === id)!), id: `new-${++made}`, position: at + 1 };
      pages.push(slide);
      return route.fulfill({ status: 201, json: { slide } });
    }
    if (path.startsWith("/api/slides/") && method === "PATCH") { const found = pages.find((one) => one.id === id); if (!found) return route.fulfill({ status: 404, json: { error: "Slide not found" } }); Object.assign(found, structuredClone(body)); return route.fulfill({ json: { slide: found } }); }
    if (path.startsWith("/api/slides/") && method === "DELETE") { if (slow) await Bun.sleep(slow); if (pages.length <= 1) return route.fulfill({ status: 400, json: { error: "Desain ini butuh minimal 1 halaman." } }); pages = pages.filter((one) => one.id !== id); close(); return route.fulfill({ json: { success: true } }); }
    if (path === "/api/content/fixture/assets") return route.fulfill({ status: 201, json: { asset: { id: "pasted", contentId: "fixture", role: "source", type: "image", storageKey: "pasted.png", originalFilename: "tempel.png" }, reused: false } });
    if (path === "/api/brand-kits") return route.fulfill({ json: { kits } });
    if (path === "/api/content/fixture") return route.fulfill({ json: { content: { id: "fixture", title: "Uji" }, outputs: [output], captions: [], metadata: [], assets: [], templates: [{ id: "tmpl_classic_white_images", type: "carousel", isActive: true, name: "Classic White" }], slides: inOrder(), ...extra } });
    return route.fulfill({ json: { success: true } });
  });
  await page.goto(base, { timeout: 40_000 });
  await page.locator(".carousel-preview iframe").waitFor({ timeout: 40_000 }).catch((error: Error) => { throw new Error(`${error.message}\n${errors.join("\n")}`); });
  /** The pages as they are stored: their titles, in order. */
  const titles = () => inOrder().map((one) => one.content.heading || one.content.title || "(kosong)").join(" ");
  const until = async (label: string, wanted: string, read: () => unknown = titles) => {
    let now: unknown;
    for (let i = 0; i < 50; i++) { now = await read(); if (now === wanted) break; await page.waitForTimeout(100); }
    expect({ label, now }).toEqual({ label, now: wanted });
    // And the strip shows as many pages.
    await page.waitForFunction((count: number) => document.querySelectorAll('[data-testid="page-card"]').length === count, pages.length);
  };
  const card = (place: number) => page.getByRole("button", { name: `Pilih halaman ${place}`, exact: true });
  const pick = async (place: number) => { await card(place).click(); await page.waitForTimeout(120); };
  const press = async (keys: string) => { await page.evaluate(() => (document.activeElement as HTMLElement | null)?.blur()); await page.keyboard.press(keys); };
  const undo = () => press("Control+z"), redo = () => press("Control+Shift+z");
  const act = (name: string) => page.getByRole("button", { name, exact: true }).click();
  const selected = async () => (await page.locator('.carousel-slide-select[aria-pressed="true"]').getAttribute("aria-label"))!;
  const says = (text: string | RegExp) => page.getByText(text).first().waitFor({ timeout: 5_000 });
  /** The page's title, typed in its panel field. */
  const title = async (text: string) => { await openTask(page, "Judul"); await page.locator('#slide-field-2, #slide-field-4').filter({ visible: true }).first().fill(text); };
  /** A notice's button: the notices lie on one another until the pointer is on them. */
  const notice = async (text: string) => { await page.locator("[data-sonner-toast]").first().hover(); await page.waitForTimeout(500); await page.locator("[data-sonner-toast]").filter({ hasText: text }).first().getByRole("button", { name: "Urungkan" }).click(); await page.mouse.move(5, 500); };
  return { page, until, pick, press, undo, redo, act, title, notice, refused, down, errors, selected, says, card, at: (place: number) => inOrder()[place - 1], titles, output, shut: () => context.close() };
}

test("a page removed, copied, moved or added goes back with Ctrl+Z and forward with Ctrl+Shift+Z", async () => {
  const e = await open();
  await e.pick(2);
  await e.act("Hapus halaman 2");
  await e.until("dihapus", "Satu Tiga Empat");
  await e.undo();
  await e.until("kembali", "Satu Dua Tiga Empat");
  expect(e.at(2)).toMatchObject({ templateSlideType: "textImage", content: { heading: "Dua", body: "Isi dua." }, styleOverrides: LOOK });
  await e.redo();
  await e.until("dihapus lagi", "Satu Tiga Empat");
  await e.undo();
  await e.until("kembali lagi", "Satu Dua Tiga Empat");
  // The first page comes back first.
  await e.pick(1);
  await e.act("Hapus halaman 1");
  await e.until("sampul dihapus", "Dua Tiga Empat");
  await e.undo();
  await e.until("sampul kembali", "Satu Dua Tiga Empat");
  // Moved.
  await e.pick(4);
  await e.act("Pindahkan halaman 4 sebelumnya");
  await e.until("digeser", "Satu Dua Empat Tiga");
  await e.undo();
  await e.until("geser diurungkan", "Satu Dua Tiga Empat");
  await e.redo();
  await e.until("geser diulangi", "Satu Dua Empat Tiga");
  await e.undo();
  await e.until("geser diurungkan lagi", "Satu Dua Tiga Empat");
  // Copied, with the keys.
  await e.pick(3);
  await e.press("Control+d");
  // The copy stands next to its original, and is the open page.
  await e.until("diduplikat", "Satu Dua Tiga Tiga Empat");
  expect(await e.selected()).toBe("Pilih halaman 4");
  await e.undo();
  await e.until("duplikat diurungkan", "Satu Dua Tiga Empat");
  // Added.
  await e.pick(2);
  await e.page.getByRole("button", { name: "Tambah halaman", exact: true }).click();
  await e.page.getByRole("dialog").getByRole("button", { name: /Kutipan/ }).first().click();
  await e.until("ditambah", "5", () => String(e.titles().split(" ").length));
  expect(e.at(3).templateSlideType).toBe("quote");
  await e.page.getByRole("dialog").waitFor({ state: "detached" });
  await e.undo();
  await e.until("tambah diurungkan", "Satu Dua Tiga Empat");
  await e.redo();
  await e.until("tambah diulangi", "5", () => String(e.titles().split(" ").length));
  expect(e.at(3).templateSlideType).toBe("quote");
  expect(e.errors).toEqual([]);
  await e.shut();
}, 120_000);

test("a row of different steps goes all the way back, pressed quickly, and all the way forward", async () => {
  const e = await open();
  await e.pick(3);
  await e.title("Tiga-baru");
  await e.until("judul", "Satu Dua Tiga-baru Empat");
  await e.act("Hapus halaman 3");
  await e.until("dihapus", "Satu Dua Empat");
  await e.pick(3);
  await e.act("Pindahkan halaman 3 sebelumnya");
  await e.until("digeser", "Satu Empat Dua");
  await e.pick(1);
  await e.act("Hapus halaman 1");
  await e.until("sampul dihapus", "Empat Dua");
  for (let i = 0; i < 4; i++) await e.undo();
  await e.until("semua diurungkan", "Satu Dua Tiga Empat");
  for (let i = 0; i < 4; i++) await e.redo();
  await e.until("semua diulangi", "Empat Dua");
  expect(e.errors).toEqual([]);
  await e.shut();
}, 90_000);

test("a step the server refuses stays: the same key does it again, and the step before it is left alone", async () => {
  const e = await open();
  await e.pick(4);
  await e.act("Pindahkan halaman 4 sebelumnya");
  await e.until("digeser", "Satu Dua Empat Tiga");
  await e.pick(2);
  await e.act("Hapus halaman 2");
  await e.until("dihapus", "Satu Empat Tiga");
  // The page cannot be put back right now.
  e.refused.push("POST /api/outputs/carousel/slides$");
  await e.undo();
  await e.says("Server sibuk.");
  await e.page.waitForTimeout(500);
  await e.until("tidak ada yang berubah", "Satu Empat Tiga");
  await e.undo();
  await e.until("dicoba lagi", "Satu Dua Empat Tiga");
  // Nor can the order.
  e.refused.push("reorder$");
  await e.undo();
  await e.says(/Urutan halaman gagal disimpan/);
  await e.page.waitForTimeout(300);
  await e.until("urutan tetap", "Satu Dua Empat Tiga");
  await e.undo();
  await e.until("urutan dicoba lagi", "Satu Dua Tiga Empat");
  await e.redo();
  await e.until("maju satu", "Satu Dua Empat Tiga");
  await e.redo();
  await e.until("maju dua", "Satu Empat Tiga");
  expect(e.errors).toEqual([]);
  await e.shut();
}, 90_000);

test("Urungkan in a notice: a page comes back even when the page before it is gone, or when the first try fails", async () => {
  const e = await open();
  await e.pick(3);
  await e.act("Hapus halaman 3");
  await e.until("tiga dihapus", "Satu Dua Empat");
  await e.pick(2);
  await e.act("Hapus halaman 2");
  await e.until("dua dihapus", "Satu Empat");
  // The older notice first: the page this one followed (Dua) is not there any more.
  e.refused.push("POST /api/outputs/carousel/slides$");
  await e.notice("Halaman 3 dihapus");
  await e.says("Server sibuk.");
  await e.until("belum kembali", "Satu Empat");
  // What the notice could not do, Ctrl+Z still can: both pages, in their places.
  await e.undo();
  await e.until("dua kembali", "Satu Dua Empat");
  await e.undo();
  await e.until("tiga kembali", "Satu Dua Tiga Empat");
  await e.pick(3);
  await e.act("Hapus halaman 3");
  await e.until("tiga dihapus lagi", "Satu Dua Empat");
  await e.pick(2);
  await e.act("Hapus halaman 2");
  await e.until("dua dihapus lagi", "Satu Empat");
  await e.notice("Halaman 3 dihapus");
  await e.until("tiga kembali lebih dulu", "Satu Tiga Empat");
  await e.undo();
  await e.until("dua kembali sesudahnya", "Satu Dua Tiga Empat");
  expect(e.errors).toEqual([]);
  await e.shut();
}, 90_000);

test("several pages removed together: what came back stays back when the server stops half-way, the rest follows on the next try", async () => {
  const e = await open();
  await e.pick(2);
  await e.card(3).click({ modifiers: ["Control"] });
  await e.page.getByTestId("page-pick-bar").getByRole("button", { name: "Hapus" }).click();
  await e.until("dua halaman dihapus", "Satu Empat");
  await e.undo();
  await e.until("keduanya kembali", "Satu Dua Tiga Empat");
  await e.redo();
  await e.until("keduanya dihapus lagi", "Satu Empat");
  // The last one removed comes back; the other is refused.
  let asked = 0;
  await e.page.route("**/api/outputs/carousel/slides", (route: any) => (++asked === 2 ? route.fulfill({ status: 500, json: { error: "Server sibuk." } }) : route.fallback()));
  await e.undo();
  await e.says("Server sibuk.");
  await e.until("setengah jalan", "Satu Tiga Empat");
  await e.undo();
  await e.until("sisanya", "Satu Dua Tiga Empat");
  expect(e.errors).toEqual([]);
  await e.shut();
}, 90_000);

test("Ctrl+Z pressed while a page is still being removed brings that page back, not the change before it", async () => {
  const e = await open({ slow: 700 });
  await e.pick(4);
  await e.act("Pindahkan halaman 4 sebelumnya");
  await e.until("digeser", "Satu Dua Empat Tiga");
  await e.pick(2);
  await e.act("Hapus halaman 2");
  await e.undo();
  await e.page.waitForTimeout(1200);
  await e.until("halaman itu kembali", "Satu Dua Empat Tiga");
  expect(e.errors).toEqual([]);
  await e.shut();
}, 60_000);

test("removing the open page opens the one that takes its place, not the first", async () => {
  const e = await open();
  await e.pick(3);
  await e.act("Hapus halaman 3");
  await e.until("dihapus", "Satu Dua Empat");
  expect(await e.selected()).toBe("Pilih halaman 3");
  await e.act("Hapus halaman 3");
  await e.until("yang terakhir dihapus", "Satu Dua");
  expect(await e.selected()).toBe("Pilih halaman 2");
  expect(e.errors).toEqual([]);
  await e.shut();
}, 60_000);

test("text that did not save is sent again before the pages are read back, so it is never lost", async () => {
  const e = await open();
  await e.pick(2);
  e.down.push("PATCH /api/slides/s2$");
  await e.title("Dua-baru");
  await e.page.locator('.studio-save[data-state="error"]').waitFor();
  await e.until("belum tersimpan", "Satu Dua Tiga Empat");
  // Another page is typed in and does save; the first one is still only on the screen.
  await e.pick(3);
  await e.title("Tiga-baru");
  await e.until("yang ini tersimpan", "Satu Dua Tiga-baru Empat");
  // Still down: the page stays, so nothing typed goes.
  await e.pick(4);
  await e.act("Hapus halaman 4");
  await e.says(/Perubahan terakhir belum tersimpan/);
  await e.until("tidak dihapus", "Satu Dua Tiga-baru Empat");
  // The page that could not be saved may go itself, and comes back with what was typed.
  await e.pick(2);
  await e.act("Hapus halaman 2");
  await e.until("yang ini boleh", "Satu Tiga-baru Empat");
  await e.undo();
  await e.until("kembali dengan teks barunya", "Satu Dua-baru Tiga-baru Empat");
  // "Simpan lagi" in the note sends it once more.
  e.down.push("PATCH /api/slides/s3$");
  await e.pick(3);
  await e.title("Tiga-lagi");
  await e.page.locator('.studio-save[data-state="error"]').waitFor();
  e.down.length = 0;
  await e.page.locator(".studio-checks__chip").click();
  await e.page.getByRole("button", { name: "Simpan lagi" }).click();
  await e.until("disimpan lagi", "Satu Dua-baru Tiga-lagi Empat");
  // And whatever failed is sent along with the next step on the pages.
  e.refused.push("PATCH /api/slides/s3$");
  await e.title("Tiga-akhir");
  await e.page.locator('.studio-save[data-state="error"]').waitFor();
  await e.pick(4);
  await e.act("Hapus halaman 4");
  await e.until("teksnya ikut tersimpan", "Satu Dua-baru Tiga-akhir");
  expect(e.errors).toEqual([]);
  await e.shut();
}, 60_000);

test("a pasted picture, and one source on every page, are steps of their own", async () => {
  const e = await open({ extra: { articleSource: "Kabar Uji" } });
  await e.pick(2);
  await e.title("Dua-baru");
  await e.until("judul", "Satu Dua-baru Tiga Empat");
  await e.page.waitForTimeout(1000);
  // The photo is clicked in the preview (an empty one opens the picker: closed again), then a picture is pasted.
  await e.page.frameLocator(".carousel-preview iframe").locator("[data-slot]").first().click();
  await e.page.getByRole("dialog").waitFor();
  await e.page.keyboard.press("Escape");
  await e.page.getByRole("dialog").waitFor({ state: "detached" });
  await e.page.evaluate(async () => {
    const canvas = Object.assign(document.createElement("canvas"), { width: 4, height: 4 });
    const blob = await new Promise<Blob>((done) => canvas.toBlob((result) => done(result!), "image/png"));
    const data = new DataTransfer();
    data.items.add(new File([blob], "a.png", { type: "image/png" }));
    (document.activeElement as HTMLElement | null)?.blur();
    document.dispatchEvent(new ClipboardEvent("paste", { clipboardData: data, bubbles: true, cancelable: true }));
  });
  await e.until("gambar ditempel", "pasted", () => e.at(2).content.image);
  await e.undo();
  await e.until("hanya gambarnya yang pergi", "Dua-baru, tanpa gambar", () => `${e.at(2).content.heading}, ${e.at(2).content.image || "tanpa gambar"}`);
  await e.redo();
  await e.until("gambarnya kembali", "pasted", () => e.at(2).content.image);
  // One source on every page that shows one.
  await openTask(e.page, "Sumber");
  await e.page.getByRole("button", { name: /Pakai di semua halaman/ }).click();
  const sources = () => [1, 2, 3, 4].map((place) => e.at(place).content.source || "-").join(",");
  await e.until("sumber di semua", "Kabar Uji,Kabar Uji,Kabar Uji,Kabar Uji", sources);
  await e.undo();
  await e.until("sumber diurungkan", "-,-,-,-", sources);
  expect(e.at(2).content).toMatchObject({ heading: "Dua-baru", image: "pasted" });
  await e.redo();
  await e.until("sumber diulangi", "Kabar Uji,Kabar Uji,Kabar Uji,Kabar Uji", sources);
  expect(e.errors).toEqual([]);
  await e.shut();
}, 90_000);

test("a brand kit is one step: the pages' own look and the design's", async () => {
  const e = await open();
  const looks = () => `${e.output.config.editorialStyle?.backgroundColor ?? "-"} ${e.at(2).styleOverrides.backgroundColor}`;
  await e.page.getByRole("button", { name: "Opsi lain" }).click();
  await e.page.getByRole("menuitem", { name: "Terapkan brand kit…" }).click();
  await e.page.getByRole("dialog", { name: "Terapkan brand kit" }).getByRole("button", { name: "Terapkan", exact: true }).click();
  await e.until("diterapkan", "#1B1A2E #1B1A2E", looks);
  await e.page.getByRole("dialog").waitFor({ state: "detached" });
  await e.undo();
  await e.until("diurungkan", "- #F2EDE3", looks);
  expect(e.at(2).styleOverrides).toEqual(LOOK);
  await e.redo();
  await e.until("diulangi", "#1B1A2E #1B1A2E", looks);
  expect(e.errors).toEqual([]);
  await e.shut();
}, 60_000);

test("an element of a builder design that was moved goes back with Ctrl+Z", async () => {
  const doc = { version: 1, format: "4:5", background: "#101014", layers: [makeLayer("text", { bind: "title", name: "Judul", x: 100, y: 300, w: 800, h: 200, size: 80 }, "t")] };
  const e = await open({ templateId: "tmpl_layers", config: { layerTemplateId: "lt", layerTemplateName: "Desain uji", layerDoc: doc, aspectRatio: "4:5", width: 1080, height: 1350 }, pages: [make("s1", 1, "cover", { title: "Satu", image: "" })], extra: { layerTemplates: [{ id: "lt", name: "Desain uji", doc }] } });
  const at = () => { const layer = e.output.config.layerDoc.layers[0]; return `${layer.x},${layer.y}`; };
  const element = e.page.getByTestId("canvas-layer").first();
  await element.click();
  for (let i = 0; i < 3; i++) await element.press("ArrowRight");
  await e.until("digeser", "true", () => String(at() !== "100,300"));
  await e.page.waitForTimeout(700);
  const moved = at();
  await e.undo();
  await e.until("kembali", "100,300", at);
  await e.redo();
  await e.until("diulangi", moved, at);
  expect(e.errors).toEqual([]);
  await e.shut();
}, 60_000);

test("Reels: a template switch that is taken back brings this content's own design with it", async () => {
  const doc = { version: 1, format: "9:16", background: "#101014", layers: [makeLayer("video", { x: 0, y: 0, w: 1080, h: 1920 }, "v"), makeLayer("text", { bind: "title", x: 100, y: 900, w: 800, h: 200, size: 80 }, "t")] };
  const context = await browser.newContext({ viewport: { width: 1440, height: 1000 } });
  await context.route("**/api/**", (route: any) => route.fulfill({ json: {} }));
  const page = await context.newPage(), errors: string[] = [];
  page.setDefaultTimeout(8_000);
  page.on("pageerror", (error: Error) => errors.push(error.message));
  const templates = [{ id: "tmpl_classic_white_reels", name: "Classic White", type: "video", isActive: true, defaultConfig: {} }];
  await page.goto(`${base}?reel=${encodeURIComponent(JSON.stringify({ doc, templates }))}`, { timeout: 40_000 });
  await page.locator(".studio-rail").waitFor({ timeout: 40_000 });
  const last = async (wanted: string) => { await page.waitForFunction((id: string) => (window as any).saves.at(-1)?.[0] === id, wanted); return (await page.evaluate(() => (window as any).saves.at(-1)[1])) as any; };
  await openTask(page, "Template");
  await page.getByRole("button", { name: /^Pakai template .*Classic White/ }).first().click();
  expect((await last("tmpl_classic_white_reels")).layoutStyle).toBe("classic-white");
  await page.evaluate(() => (document.activeElement as HTMLElement | null)?.blur());
  await page.keyboard.press("Control+z");
  const back = await last("tmpl_layers_reel");
  expect([back.layoutStyle, back.restoreLayerDoc, back.layerDocEdited, back.layerDoc.background]).toEqual(["layers-reel", true, true, "#101014"]);
  expect(errors).toEqual([]);
  await context.close();
}, 60_000);

test("several pages copied together stand together after the last of them, as one step", async () => {
  const e = await open();
  await e.pick(2);
  await e.card(3).click({ modifiers: ["Control"] });
  await e.page.getByTestId("page-pick-bar").getByRole("button", { name: "Duplikat" }).click();
  await e.until("diduplikat", "Satu Dua Tiga Dua Tiga Empat");
  expect(await e.selected()).toBe("Pilih halaman 4");
  await e.undo();
  await e.until("diurungkan", "Satu Dua Tiga Empat");
  await e.redo();
  await e.until("diulangi", "Satu Dua Tiga Dua Tiga Empat");
  expect(e.errors).toEqual([]);
  await e.shut();
}, 60_000);
