import { afterAll, beforeAll, expect, test } from "bun:test";
import { createRequire } from "node:module";
import { unlink, writeFile } from "node:fs/promises";
import { resolve } from "node:path";
import { viteAliases } from "./helpers/vite-aliases";
const { chromium } = createRequire(new URL("../apps/web/package.json", import.meta.url))("playwright");

/** The editor's header (audit A1 and B2, 23 Dec 2026): one "⋯", one "▾", every action in one place, and every notice in the chip. */
const PORT = 3162, NAME = "editor-header-validation";
const root = resolve("apps/web"), files: string[] = [];
const base = `http://127.0.0.1:${PORT}/${NAME}.html`;
let server: any, browser: any;

const reel = (change: object = {}) => ({ id: "video", type: "video", name: "Classic White Reel", status: "rendered", activeRenderId: "r1", templateId: "tmpl_classic_white_reels", config: { layoutStyle: "classic-white", aspectRatio: "9:16", headline: "Cerita di balik layar", mediaAssetId: "sumber" }, ...change });
const source = { id: "sumber", role: "source", type: "image", mimeType: "image/svg+xml", storageKey: "fixture.svg", originalFilename: "fixture.svg", width: 1080, height: 1350 };
const render = [{ id: "hasil", outputId: "video", role: "render", renderId: "r1", type: "video", mimeType: "video/mp4", storageKey: "hasil.mp4", originalFilename: "hasil.mp4" }, { id: "cover", outputId: "video", role: "cover", renderId: "r1", type: "image", mimeType: "image/jpeg", storageKey: "cover.jpg", originalFilename: "cover.jpg" }];
const post = { outputId: "video", platform: "instagram", status: "published", scheduledAt: null, publishedAt: "2026-12-23T05:39:00Z" };
const data = (change: any = {}) => ({
  content: { id: "cnt_uji", title: "Cerita di balik layar", sourceType: "x", sourceUrl: "https://x.com/a/status/1", contentStatus: "editing", ...change.content },
  outputs: change.outputs ?? [reel()], slides: change.slides ?? [], assets: change.assets ?? [source, ...render], captions: [{ id: "cap", version: 1, renderedContent: "Caption yang sudah ditulis.", captionType: "news" }],
  metadata: [], templates: [{ id: "tmpl_classic_white_reels", type: "video", isActive: true, name: "Classic White Reels" }, { id: "tmpl_classic_white_images", type: "carousel", isActive: true, name: "Classic White" }],
  publications: change.publications ?? [], downloads: change.downloads ?? [], auditLogs: change.auditLogs ?? [], layerTemplates: [], templateUsage: {}, primaryActionAfterRender: change.primary ?? "download",
});

beforeAll(async () => {
  const write = async (ext: string, body: string) => { const file = resolve(root, `${NAME}.${ext}`); files.push(file); await writeFile(file, body); return file; };
  const stores = await write("stores.ts", `import { writable } from "svelte/store"; export const navigating = writable(null); export const updated = { ...writable(false), check: async () => false }; export const page = writable({ data: { workspaceRole: "admin", workspace: { id: "ws_uji", name: "Workspace uji" }, timeZone: "Asia/Jakarta" }, url: new URL("http://localhost/content/cnt_uji"), params: {}, state: {} } as any);`);
  const nav = await write("nav.ts", "export const goto = async (to: string) => { (window as any).went = to; }; export const invalidateAll = async () => {}; export const invalidate = async () => {}; export const beforeNavigate = () => {}; export const afterNavigate = () => {}; export const onNavigate = () => {}; export const replaceState = () => {}; export const pushState = () => {}; export const preloadData = async () => {};");
  await write("vite.ts", `import { defineConfig } from "vite"; import { svelte } from "@sveltejs/vite-plugin-svelte"; import tailwindcss from "@tailwindcss/vite"; export default defineConfig({publicDir:"static",plugins:[tailwindcss(),svelte({configFile:false})],resolve:{alias:${JSON.stringify({ ...viteAliases(root), "$app/stores": stores, "$app/navigation": nav })}},server:{host:"127.0.0.1",port:${PORT},strictPort:true}});`);
  await write("html", `<html><head><meta name="viewport" content="width=device-width,initial-scale=1"></head><body><div id="app"></div><script type="module" src="/${NAME}.ts"></script></body></html>`);
  await write("ts", `
    import { mount } from 'svelte'; import Isi from './src/routes/content/[id]/+page.svelte'; import CanvaEditor from './src/lib/components/CanvaEditor.svelte'; import CarouselEditor from './src/lib/components/CarouselEditor.svelte';
    import { Toaster } from './src/lib/components/ui/sonner/index.js'; import './src/app.css';
    const query = new URLSearchParams(location.search);
    mount(Toaster, { target: document.body });
    const kotak = document.getElementById('app')!; kotak.className = 'page--workspace page--full min-h-dvh px-2 py-(--page-padding-y)';
    mount(Isi, { target: kotak, props: { data: { ...JSON.parse(query.get('data')!), CanvaEditor, CarouselEditor } } as any });
  `);
  server = Bun.spawn([process.execPath, "x", "vite", "--config", `${NAME}.vite.ts`], { cwd: root, stdout: "ignore", stderr: "ignore" });
  browser = await chromium.launch({ headless: true, ...(process.env.CHROME_PATH ? { executablePath: process.env.CHROME_PATH } : {}), args: ["--no-sandbox"] });
  for (let attempt = 0; attempt < 80; attempt++) { try { if ((await fetch(base)).ok) break; } catch {} await Bun.sleep(500); }
}, 60_000);
afterAll(async () => { await browser?.close(); server?.kill(); for (const file of files) await unlink(file).catch(() => {}); });

async function open(change: object = {}, { phone = false } = {}) {
  const ctx = await browser.newContext(phone ? { viewport: { width: 390, height: 844 }, isMobile: true, hasTouch: true } : { viewport: { width: 1440, height: 900 } });
  const page = await ctx.newPage(), sent: Array<[string, string, any]> = [], errors: string[] = [];
  page.on("pageerror", (error: Error) => errors.push(error.message));
  const fixture = data(change);
  await page.route("**/api/**", (route: any) => {
    const request = route.request(), path = new URL(request.url()).pathname; let body = null; try { body = request.postDataJSON(); } catch { /* none */ }
    if (path.includes("/storage/")) return route.fulfill({ contentType: "image/svg+xml", body: '<svg xmlns="http://www.w3.org/2000/svg" width="1080" height="1350"><rect width="1080" height="1350" fill="#3d5c65"/></svg>' });
    if (request.method() !== "GET") sent.push([request.method(), path, body]);
    return route.fulfill({ json: path === "/api/content/cnt_uji" ? {} : { output: fixture.outputs[0], results: [{ id: "cnt_uji", ok: true }] } });
  });
  await page.goto(`${base}?data=${encodeURIComponent(JSON.stringify(fixture))}`);
  await page.locator("header h1").first().waitFor({ timeout: 25_000 }).catch((error: Error) => { throw new Error(`${error.message}\n${errors.join("\n")}`); });
  await page.waitForTimeout(500);
  return { page, sent, errors, close: () => ctx.close() };
}
const words = (text: string) => text.replace(/\s+/g, " ").trim();
const more = (page: any) => page.getByRole("button", { name: "Opsi lain", exact: true });
const lines = async (page: any) => (await page.getByRole("menuitem").evaluateAll((items: HTMLElement[]) => items.filter((item) => item.checkVisibility()).map((item) => item.innerText))).map(words);
const chip = (page: any) => page.getByTestId("output-readiness").getByRole("button").first();
/** Everything to press in the header; what became of the content (Tayang) is a status. */
const buttons = (page: any) => page.locator(".studio-header").evaluate((header: HTMLElement) => [...header.querySelectorAll<HTMLElement>("a, button")].filter((item) => item.checkVisibility() && !item.closest(".studio-header__title")).length);

const CONTENT_MENU = ["Ringkasan dan riwayat", "Sumber", "Ganti nama", "Tambah desain", "Duplikat, juga sebagai 4:5", "Terapkan brand kit…", "Jadikan default template", "Layar penuh", "Cek kualitas sumber"];
const FILE_MENU = ["Publikasikan", "Simpan / bagikan", "Putar hasil", "Render ulang", "Download cover JPEG", "Tandai sudah diposting"];

test("a finished reel: at most seven buttons, two menus, and no action in both", async () => {
  const { page, errors, close } = await open({ publications: [post] });
  expect(await buttons(page)).toBeLessThanOrEqual(7);
  expect(await page.locator(".studio-header__title").getByRole("button").innerText()).toBe("Tayang di Instagram");
  await more(page).click();
  const first = await lines(page);
  expect(first.filter((line) => line !== "Cek kualitas sumber")).toEqual(CONTENT_MENU.filter((line) => line !== "Cek kualitas sumber"));
  expect(await page.locator(".studio-header [role=group][aria-label]").evaluateAll((groups: HTMLElement[]) => groups.map((group) => group.getAttribute("aria-label")).filter((label) => ["Konten", "Halaman", "Desain", "Tampilan"].includes(label!)))).toEqual(["Konten", "Desain", "Tampilan"]);
  await page.keyboard.press("Escape");
  await page.getByTestId("download-more").click();
  const second = await lines(page);
  expect(second).toEqual(FILE_MENU);
  expect(first.filter((line) => second.includes(line))).toEqual([]);
  expect(await page.getByTestId("download-mp4").getAttribute("href")).toBe("/api/outputs/video/download");
  // What went: marking as final, and the second copies of Download, Caption and Salin caption.
  for (const gone of ["Tandai final", "Download hasil render", "Salin caption", "Daur ulang jadi draft baru"]) expect([gone, [...first, ...second].includes(gone)]).toEqual([gone, false]);
  expect(errors).toEqual([]);
  await close();
}, 90_000);

test("the button is the next step: Render, Render ulang after a change, how far it is while it runs", async () => {
  const fresh = await open({ outputs: [reel({ status: "draft", activeRenderId: null })], assets: [source] });
  expect([await fresh.page.getByTestId("render").innerText(), await fresh.page.getByTestId("download-more").count(), await fresh.page.getByTestId("download-mp4").isDisabled()]).toEqual(["Render video", 0, true]);
  await fresh.close();
  const changed = await open({ outputs: [reel({ status: "ready" })] });
  expect(await changed.page.getByTestId("render").innerText()).toBe("Render ulang");
  await changed.page.getByTestId("download-more").click();
  expect(await lines(changed.page)).toEqual(["Download versi lama", "Publikasikan", "Simpan / bagikan", "Putar hasil", "Download cover JPEG", "Tandai sudah diposting"]);
  await changed.close();
  // The workspace setting "Publikasikan" after a render: Download is the first line of the menu then.
  const publish = await open({ primary: "publish" });
  expect(await publish.page.getByTestId("publish").innerText()).toBe("Publikasikan");
  await publish.page.getByTestId("download-more").click();
  expect((await lines(publish.page)).slice(0, 2)).toEqual(["Download MP4", "Simpan / bagikan"]);
  await publish.close();
}, 90_000);

test("notices wait in the chip, each with its own button, and nothing stands above the design", async () => {
  const taken = { id: "d1", outputId: "video", channel: "web", downloadedAt: "2026-12-20T07:20:00Z", by: { name: "Budi", username: "budi", token: null }, note: null, freshness: "edited", kind: "video" };
  const { page, sent, errors, close } = await open({ content: { mediaPurgedAt: "2026-12-22T03:00:00Z", mediaPurge: { scope: "videos", auto: true }, archivedAt: "2026-12-22T03:00:00Z", archivedBy: "system" }, downloads: [taken] });
  expect((await page.locator(".studio-header").boundingBox()).y).toBeLessThanOrEqual(12);
  const header = await page.locator(".studio-header").boundingBox(), stage = await page.locator("[data-preview-panel]").boundingBox();
  expect(stage.y - (header.y + header.height)).toBeLessThanOrEqual(2);
  expect(words(await chip(page).innerText())).toMatch(/^\d perlu dicek$/);
  await chip(page).click();
  const list = page.getByRole("dialog", { name: "Perlu dicek" });
  for (const [id, title, action] of [["files-purged", "Hasil render dan video sumber sudah dihapus", "Buat ulang"], ["download-changed", "Versi yang di-download sudah berbeda", "Lihat riwayat"], ["content-archived", "Konten ini di Arsip", "Keluarkan dari Arsip"]]) {
    const item = list.getByTestId(id);
    expect([id, await item.locator("strong").innerText(), await item.getByRole("button").innerText()]).toEqual([id, title, action]);
  }
  await list.getByRole("button", { name: "Buat ulang" }).click();
  await list.waitFor({ state: "detached" });
  expect(sent).toEqual([["POST", "/api/content/files/regenerate", { ids: ["cnt_uji"] }]]);
  expect(errors).toEqual([]);
  await close();

  // A finished content in Arsip asks for nothing: the chip says where it is, in words.
  const archived = await open({ content: { archivedAt: "2026-12-22T03:00:00Z" }, publications: [post] });
  expect(words(await chip(archived.page).innerText())).toBe("Di Arsip");
  await archived.close();
}, 90_000);

test("a failure opens the list by itself; closing it is enough", async () => {
  const { page, errors, close } = await open({ content: { contentStatus: "ingest_failed" }, auditLogs: [{ id: "a1", eventType: "content.import_failed", details: { message: "403 Forbidden" }, createdAt: "2026-12-23T03:00:00Z" }] });
  const list = page.getByRole("dialog", { name: "Perlu dicek" });
  await list.getByText("Media dari link belum ada").waitFor();
  expect(await list.getByText("403 Forbidden").isVisible()).toBe(false);
  // Escape closes it from anywhere, and working on does not bring it back.
  await page.keyboard.press("Escape");
  await list.waitFor({ state: "detached" });
  await page.locator(".studio-rail__task").first().click();
  await page.waitForTimeout(300);
  expect(await list.count()).toBe(0);
  expect(await page.getByTestId("notes-said").innerText()).toBe("Media dari link belum ada");
  // Its button opens the same card a content without a design shows on the page.
  await chip(page).click();
  await list.getByTestId("source-ask-open").click();
  await page.getByRole("dialog").getByTestId("source-ask").waitFor();
  expect(errors).toEqual([]);
  await close();
}, 60_000);

test("Layar penuh: the menu is drawn over the design, and a dialog leaves full screen first", async () => {
  const { page, errors, close } = await open();
  await more(page).click();
  await page.getByRole("menuitem", { name: "Layar penuh" }).click();
  await page.waitForFunction(() => !!document.fullscreenElement);
  await page.getByTestId("download-more").click();
  const item = page.getByTestId("mark-posted");
  await item.waitFor();
  // Only what is inside the full-screen element is on the screen.
  expect(await item.evaluate((element: HTMLElement) => Boolean(document.fullscreenElement?.contains(element)))).toBe(true);
  await item.click();
  await page.waitForFunction(() => !document.fullscreenElement);
  await page.getByRole("dialog").waitFor();
  expect(errors).toEqual([]);
  await close();
}, 60_000);

test("Render with something missing says so every time; typing alone never opens the list", async () => {
  const card = reel({ status: "draft", activeRenderId: null, templateId: "tmpl_reels_facts", config: { layoutStyle: "reels-facts", aspectRatio: "9:16", headline: "Tiga fakta", mediaAssetId: "sumber", facts: [{ id: "f1", title: "Fakta", text: "Isi", source: "", seconds: 4 }, { id: "f2", title: "Fakta dua", text: "Isi", source: "", seconds: 4 }] } });
  const { page, sent, errors, close } = await open({ outputs: [card], assets: [source] });
  const list = page.getByRole("dialog", { name: "Perlu dicek" });
  expect(await list.count()).toBe(0);
  for (let press = 0; press < 2; press++) {
    await page.getByTestId("render").click();
    await list.getByTestId("save-note").getByText("Render belum dimulai").waitFor();
    await page.keyboard.press("Escape");
    await list.waitFor({ state: "detached" });
  }
  expect(sent.filter(([, path]) => path.endsWith("/render"))).toEqual([]);
  expect(errors).toEqual([]);
  await close();
}, 60_000);

test("Ringkasan dan riwayat is one dialog; Duplikat asks which size", async () => {
  const { page, sent, errors, close } = await open({ auditLogs: [{ id: "a1", eventType: "content.created", details: {}, createdAt: "2026-12-23T03:00:00Z" }] });
  await more(page).click();
  await page.getByTestId("content-summary").click();
  const dialog = page.getByTestId("summary-dialog");
  await dialog.getByRole("heading", { name: "Konteks editorial" }).waitFor();
  await dialog.getByRole("tab", { name: "Riwayat (1)" }).click();
  expect(await dialog.getByTestId("activity-entry").count()).toBe(1);
  await page.keyboard.press("Escape");
  await dialog.waitFor({ state: "detached" });
  await more(page).click();
  await page.getByTestId("duplicate-output").click();
  await page.getByTestId("duplicate-output-ratio").click();
  await page.getByText("dibuat").first().waitFor();
  expect(sent.filter(([, path]) => path.endsWith("/duplicate"))).toEqual([["POST", "/api/outputs/video/duplicate", { ratio: "4:5" }]]);
  expect(errors).toEqual([]);
  await close();
}, 60_000);

test("a phone: the page's actions are in the menu, and nothing runs off the screen", async () => {
  const slide = (id: string, position: number) => ({ id, outputId: "carousel", position, templateSlideType: "cover", content: { title: `Halaman ${position}`, image: "sumber" }, styleOverrides: {} });
  const carousel = { outputs: [{ id: "carousel", type: "carousel", templateId: "tmpl_classic_white_images", name: "Carousel", status: "draft", config: { imageMode: "carousel" } }], slides: [slide("s1", 1), slide("s2", 2)], assets: [source] };
  const phone = await open(carousel, { phone: true });
  await more(phone.page).click();
  const onPhone = await lines(phone.page);
  expect(onPhone.slice(3, 7)).toEqual(["Duplikat halaman ini", "Geser ke kiri", "Geser ke kanan", "Hapus halaman ini"]);
  expect(await phone.page.evaluate(() => document.documentElement.scrollWidth - innerWidth)).toBe(0);
  expect(phone.errors).toEqual([]);
  await phone.close();
  // A computer has them beside the pages; only copying a page's look is in the menu there.
  const wide = await open(carousel);
  await more(wide.page).click();
  const onComputer = await lines(wide.page);
  expect(onComputer.filter((line) => /halaman ini/.test(line))).toEqual(["Salin gaya halaman ini"]);
  expect(await wide.page.getByRole("button", { name: "Duplikat halaman 1" }).isVisible()).toBe(true);
  expect(wide.errors).toEqual([]);
  await wide.close();
}, 90_000);
