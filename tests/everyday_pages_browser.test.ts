import { afterAll, beforeAll, expect, test } from "bun:test";
import { createRequire } from "node:module";
import { unlink, writeFile } from "node:fs/promises";
import { resolve } from "node:path";
import { viteAliases } from "./helpers/vite-aliases";
const { chromium } = createRequire(new URL("../apps/web/package.json", import.meta.url))("playwright");

/** Step 2 of the front-end audit (docs/audit-frontend-2026-12-23.md): Konten, Publikasi, Buat konten and Aset, the pages used every day. */
const PORT = 3160, NAME = "everyday-pages-validation";
const root = resolve("apps/web"), files: string[] = [];
const base = `http://127.0.0.1:${PORT}/${NAME}.html`;
let server: any, browser: any;

beforeAll(async () => {
  const write = async (ext: string, body: string) => { const file = resolve(root, `${NAME}.${ext}`); files.push(file); await writeFile(file, body); return file; };
  const where = `new URL("http://localhost" + (new URLSearchParams(location.search).get("path") || "/content"))`;
  const data = `{ user: { role: "admin" }, workspace: { id: "ws_uji", name: "Workspace uji", slug: "uji" }, workspaceRole: "admin", timeZone: "Asia/Jakarta" }`;
  const stores = await write("stores.ts", `import { writable } from "svelte/store"; export const navigating = writable(null); export const updated = { ...writable(false), check: async () => false }; export const page = writable({ data: ${data}, url: ${where}, params: {}, state: {} } as any);`);
  const nav = await write("nav.ts", "export const goto = async (to: string) => { (window as any).went = to; }; export const invalidateAll = async () => {}; export const invalidate = async () => {}; export const beforeNavigate = () => {}; export const afterNavigate = () => {}; export const onNavigate = () => {}; export const replaceState = () => {}; export const pushState = () => {}; export const preloadData = async () => {};");
  const alias = { ...viteAliases(root), "$app/stores": stores, "$app/navigation": nav };
  await write("vite.ts", `import { defineConfig } from "vite"; import { svelte } from "@sveltejs/vite-plugin-svelte"; import tailwindcss from "@tailwindcss/vite"; export default defineConfig({publicDir:"static",plugins:[tailwindcss(),svelte({configFile:false})],resolve:{alias:${JSON.stringify(alias)}},server:{host:"127.0.0.1",port:${PORT},strictPort:true}});`);
  await write("html", `<html><head><meta name="viewport" content="width=device-width,initial-scale=1"></head><body class="px-2 py-4"><div id="app"></div><script type="module" src="/${NAME}.ts"></script></body></html>`);
  await write("ts", `
    import { createRawSnippet, mount } from 'svelte';
    import Konten from './src/routes/content/+page.svelte'; import Posts from './src/routes/posts/+page.svelte'; import Baru from './src/routes/content/new/+page.svelte'; import Aset from './src/routes/assets/+page.svelte';
    import PostWizard from './src/lib/components/publish/PostWizard.svelte'; import SourceAsk from './src/lib/components/SourceAskCard.svelte'; import ConfirmHost from './src/lib/components/ConfirmHost.svelte'; import { Toaster } from './src/lib/components/ui/sonner/index.js'; import './src/app.css';
    const query = new URLSearchParams(location.search), views: any = { konten: Konten, posts: Posts, baru: Baru, aset: Aset, ask: SourceAsk, wizard: PostWizard };
    if (query.has('dark')) document.documentElement.classList.add('dark');
    const view = query.get('view')!, props = JSON.parse(query.get('props') || '{}');
    const wizard = { accounts: [{ id: 'ig', platform: 'instagram', username: 'uji', displayName: 'Uji', status: 'active', metadata: { connection: 'meta_token' } }], onCreated() {}, payload: () => ({}), caption: '', files: [{ storageKey: 'uji.mp4', mimeType: 'video/mp4', width: 1080, height: 1920, duration: 20, bytes: 1000000 }], media: createRawSnippet(() => ({ render: () => '<div style="height:1600px">Media</div>' })) };
    mount(Toaster, { target: document.body }); mount(ConfirmHost, { target: document.body });
    mount(views[view], { target: document.getElementById('app')!, props: view === 'wizard' ? { ...wizard, ...props } : view === 'ask' ? props : { data: props } });
  `);
  server = Bun.spawn([process.execPath, "x", "vite", "--config", `${NAME}.vite.ts`], { cwd: root, stdout: "ignore", stderr: "ignore" });
  browser = await chromium.launch({ headless: true, ...(process.env.CHROME_PATH ? { executablePath: process.env.CHROME_PATH } : {}), args: ["--no-sandbox"] });
  for (let attempt = 0; attempt < 80; attempt++) { try { if ((await fetch(base)).ok) break; } catch {} await Bun.sleep(500); }
}, 60_000);
afterAll(async () => { await browser?.close(); server?.kill(); for (const file of files) await unlink(file).catch(() => {}); });

const PHONE = { viewport: { width: 390, height: 844 }, isMobile: true, hasTouch: true };
async function open(view: string, props: object, { phone = false, extra = "", context }: { phone?: boolean; extra?: string; context?: any } = {}) {
  const ctx = context ?? await browser.newContext(phone ? PHONE : { viewport: { width: 1360, height: 900 } });
  const sent: Array<[string, string, any]> = [], errors: string[] = [];
  const page = await ctx.newPage();
  page.on("pageerror", (error: Error) => errors.push(error.message));
  await page.route("**/api/**", (route: any) => { const request = route.request(); if (request.url().endsWith("/thumbnail")) return route.fulfill({ contentType: "image/svg+xml", body: '<svg xmlns="http://www.w3.org/2000/svg" width="4" height="3"><rect width="4" height="3" fill="#885533"/></svg>' }); let body = null; try { body = request.postDataJSON(); } catch { /* a form or none */ } if (request.method() !== "GET") sent.push([request.method(), new URL(request.url()).pathname, body]); return route.fulfill({ json: { content: { id: "c_baru" }, outputs: [], created: true, restorable: ["fb2"], posts: 2, restored: 1 } }); });
  await page.goto(`${base}?view=${view}&props=${encodeURIComponent(JSON.stringify(props))}${extra}`);
  await page.locator('#app :is(h1, [data-slot="card"])').first().waitFor({ timeout: 25_000 }).catch((error: Error) => { throw new Error(`${error.message}\n${errors.join("\n")}`); });
  return { page, sent, errors, ctx, went: () => page.evaluate(() => (window as any).went), close: () => ctx.close() };
}
const words = (text: string) => text.replace(/\s+/g, " ").trim();
const seen = (locator: any) => locator.filter({ visible: true });
const overflow = (page: any) => page.evaluate(() => document.documentElement.scrollWidth - innerWidth);

// --- Konten ---
const file = (name: string, change: object = {}) => ({ outputId: `o_${name}`, name, kind: "video", stale: false, files: 1, href: "/api/x", ...change });
const taken = { count: 1, at: "2026-12-20T05:00:00Z", by: null, channel: "web", label: "Di-download 20 Des", freshness: "current", note: null };
const row = (id: string, change: object = {}) => ({ id, title: id, displayTitle: `Judul ${id}`, stage: "rendered", pipelineStage: "rendered", contentStatus: "generated", sourceType: "x", sourceUrl: "https://x.com/a/status/1", outputCount: 1, renderedCount: 1, createdAt: "2026-12-20T03:00:00Z", updatedAt: "2026-12-20T03:00:00Z", downloads: [file("Reels")], downloaded: null, publication: null, ...change });
const rows = [
  row("siap", { stage: "generated", pipelineStage: "caption_ready", renderedCount: 0, downloads: [] }),
  row("dirender"),
  row("di-download", { downloaded: taken }),
  // Out, and edited after that: its file is of the older version.
  row("tayang", { stage: "generated", pipelineStage: "caption_ready", downloads: [file("Reels", { stale: true })], downloaded: taken, publication: { published: 2, lastPublishedAt: "2026-12-21T05:39:00Z", scheduled: 0, nextScheduledAt: null, nextScheduledPlatform: null, failed: 0, platforms: ["facebook", "instagram"], manual: [] } }),
];
const library = (change: object = {}) => ({ contents: rows, counts: { all: 4, draft: 0, generated: 1, rendered: 3 }, total: 4, nextOffset: 4, hasMore: false, nextCursor: null, stage: "all", kind: "all", work: "all", sort: "newest", q: "", downloaded: "all", view: "table", trash: false, posted: "all", files: "all", archived: "hide", workspaceId: "ws_uji", date: null, dateBy: "created", today: "2026-12-23", trashDays: 30, canPurge: true,
  shortcuts: { createdToday: 3, renderedToday: 4, downloadedToday: 0, ready: 2, published: 21, archived: 0, purged: 0 }, ...change });
/** Everything to press or type in between the title and the first item. */
const controls = (page: any) => page.evaluate(() => {
  const list = document.querySelector("table")!.getBoundingClientRect().top;
  return [...document.querySelectorAll<HTMLElement>('[data-slot="page"] :is(a, button, input, select)')].filter((element) => { const box = element.getBoundingClientRect(); return box.width > 4 && box.bottom <= list && element.checkVisibility(); }).length;
});

test("Konten: ten controls instead of 21, and every other filter together behind one button", async () => {
  const { page, went, errors, close } = await open("konten", library());
  expect(await controls(page)).toBeLessThanOrEqual(10);
  expect(await page.getByTestId("filters-count").count()).toBe(0);
  await page.getByTestId("filters-toggle").click();
  const panel = page.getByTestId("filters-panel");
  expect(await panel.locator("select").count()).toBe(7);
  expect((await panel.getByRole("group", { name: "Hari ini" }).getByRole("link").allInnerTexts()).map(words)).toEqual(["Dibuat 3", "Dirender 4", "Di-download 0"]);
  // A choice works at once and the panel stays for the next one.
  await page.getByTestId("filter-kind").selectOption({ index: 1 });
  expect(await went()).toStartWith("/content?kind=");
  await page.getByTestId("filter-downloaded").selectOption("ready");
  expect(await went()).toBe("/content?downloaded=ready");
  expect(await panel.isVisible()).toBe(true);
  await page.keyboard.press("Escape");
  // Order, table or grid, and Tempat sampah: "⋯".
  await seen(page.getByTestId("page-menu")).click();
  expect((await page.getByRole("menuitemradio").allInnerTexts()).map(words)).toEqual(["Terbaru dibuat", "Terlama dibuat", "Baru diperbarui", "Daftar", "Grid"]);
  expect(await page.getByTestId("open-trash").getAttribute("href")).toBe("/content?trash=1");
  await close();
  // What is set is counted on the button and can be taken away beside the list.
  const set = await open("konten", library({ kind: "reels", files: "purged" }));
  expect(await set.page.getByTestId("filters-count").innerText()).toBe("2");
  expect(await set.page.getByTestId("active-filter").count()).toBe(2);
  expect([...errors, ...set.errors]).toEqual([]);
  await set.close();
}, 90_000);

test("Konten: one status a row, and a button only while something is left to do", async () => {
  const { page, sent, errors, close } = await open("konten", library());
  const line = (id: string) => page.getByRole("row").filter({ hasText: `Judul ${id}` });
  const read = async (id: string) => [words(await line(id).getByTestId("row-status").innerText()), (await seen(line(id).locator('[data-testid="row-render"], [data-testid="download"]')).allInnerTexts()).map(words)];
  expect([await read("siap"), await read("dirender"), await read("di-download"), await read("tayang")]).toEqual([
    ["Siap render", ["Render"]], ["Dirender", ["Download"]], ["Dirender sudah di-download", []], ["Tayang Facebook, Instagram", []],
  ]);
  expect((await page.getByRole("columnheader").allInnerTexts()).map(words).filter(Boolean)).toEqual(["Konten", "Status", "Aksi"]);
  await line("siap").getByText("Dari X").filter({ visible: true }).waitFor();
  // The files of a post that is out are still there, in its "⋯".
  await page.getByRole("button", { name: "Opsi Judul tayang" }).click();
  expect([await page.getByTestId("menu-download").count(), await page.getByTestId("menu-render").innerText()]).toEqual([1, "Render ulang"]);
  await page.keyboard.press("Escape");
  // The selection's bar on a computer: Download, Render and "⋯".
  await line("siap").getByRole("checkbox").click();
  await line("dirender").getByRole("checkbox").click();
  const bar = page.getByRole("toolbar", { name: "Aksi untuk konten terpilih" });
  expect(await bar.getByRole("button").or(bar.getByRole("link")).count()).toBe(4);
  expect([await seen(bar.getByTestId("bulk-download")).count(), await seen(bar.getByTestId("bulk-render")).count()]).toEqual([1, 1]);
  await bar.getByTestId("bulk-render").click();
  // Only what is ticked and has something to render is sent.
  await page.waitForFunction(() => true);
  expect(sent.map(([method, path, body]) => [method, path, body.action, body.ids])).toEqual([["POST", "/api/content/bulk", "render", ["siap"]]]);
  expect(errors).toEqual([]);
  await close();
}, 90_000);

test("Konten on a phone: no tick boxes until Pilih, then one bar at the bottom", async () => {
  const { page, errors, close } = await open("konten", library(), { phone: true });
  expect(await controls(page)).toBeLessThanOrEqual(9);
  expect((await page.locator("tbody tr").first().boundingBox()).y).toBeLessThan(844 * 0.4);
  expect(await seen(page.getByRole("checkbox")).count()).toBe(0);
  await seen(page.getByTestId("page-menu")).click();
  await page.getByTestId("pick-several").click();
  expect(await seen(page.locator("tbody").getByRole("checkbox")).count()).toBe(4);
  // While picking, a tap on the item ticks it instead of opening it.
  await page.locator("tbody tr").nth(1).locator("a").first().click();
  await page.locator("tbody tr").nth(2).locator("a").first().click();
  const bar = page.getByRole("toolbar", { name: "Aksi untuk konten terpilih" });
  await bar.getByText("2 dipilih").waitFor();
  expect(page.url()).toContain(NAME);
  const box = await bar.boundingBox();
  expect([Math.round(box.y + box.height), Math.round(box.width)]).toEqual([844, 390]);
  expect(await seen(bar.getByRole("button").or(bar.getByRole("link"))).count()).toBe(3);
  await bar.getByRole("button", { name: /^(Selesai|Batal|Tutup|Berhenti)/ }).first().click();
  await bar.waitFor({ state: "detached" });
  expect(await seen(page.getByRole("checkbox")).count()).toBe(0);
  // All filters in one sheet, with the result on its button.
  await page.getByTestId("filters-toggle").click();
  await page.getByRole("button", { name: "Tampilkan 4 konten" }).click();
  await page.getByTestId("filters-panel").waitFor({ state: "detached" });
  expect([await overflow(page), errors]).toEqual([0, []]);
  await close();
}, 90_000);

// --- Publikasi ---
const hours = (count: number) => new Date(Date.now() + count * 3_600_000).toISOString();
const target = (id: string, platform: string, status: string, change: object = {}) => ({ id, platform, status, attempts: 1, postUrl: status === "published" ? `https://contoh.id/${id}` : null, error: null, publishedAt: status === "published" ? hours(-3) : null, scheduledAt: null, updatedAt: hours(-3), options: {}, outputId: "o", manual: false, ...change });
const post = (id: string, targets: object[], change: object = {}) => ({ id, caption: `Caption ${id}\nBaris kedua`, title: `Judul ${id}`, contentId: `c_${id}`, thumbAssetId: null, kind: "reels", manual: false, sendTo: [], scheduledAt: null, createdAt: hours(-4), files: [{ storageKey: "uji.mp4", mimeType: "video/mp4" }], targets, ...change });
const publications = (change: object = {}) => ({ sendAccounts: { instagram: "@uji", facebook: "Uji" }, accounts: [], storyAccounts: {}, view: "all", q: "", more: null, counts: { all: 4, scheduled: 1, trouble: 1, live: 2 }, posts: [
  post("tayang", [target("ig", "instagram", "published"), target("st", "instagram", "published", { options: { storyOf: "ig" } }), target("fb", "facebook", "published")]),
  post("gagal", [target("ig2", "instagram", "published"), target("fb2", "facebook", "failed", { error: "Halaman menolak videonya." })]),
  post("jadwal", [target("ig3", "instagram", "queued")], { scheduledAt: hours(5) }),
  post("lama", [target("tt", "tiktok", "failed", { updatedAt: hours(-24 * 20), error: "Kendala lama." })], { createdAt: hours(-24 * 20), title: null }),
], ...change });

test("Publikasi: a row per post with one state per platform; recent trouble is open by itself", async () => {
  const { page, went, errors, close } = await open("posts", publications(), { extra: "&path=/posts" });
  const line = (id: string) => page.getByTestId("post-row").filter({ hasText: new RegExp(`(Judul|Caption) ${id}`) });
  const states = async (id: string) => (await line(id).locator('[data-testid^="platform-"]').allInnerTexts()).map(words);
  expect([await states("tayang"), await states("gagal"), await states("jadwal"), await states("lama")]).toEqual([["Tayang", "Tayang"], ["Tayang", "Facebook: Gagal"], ["Instagram: Terjadwal"], ["TikTok: Gagal"]]);
  expect(await line("tayang").getByTestId("platform-instagram").getAttribute("href")).toBe("https://contoh.id/ig");
  expect((await line("tayang").boundingBox()).height).toBeLessThan(64);
  expect(await page.getByTestId("post-detail").count()).toBe(1);
  await page.getByText("Halaman menolak videonya.").waitFor();
  expect(await line("gagal").getByRole("button", { name: "Coba lagi" }).count()).toBe(1);
  // Any other row opens on a tap, and a post without a title goes by its caption.
  await line("lama").getByRole("button", { expanded: false }).first().click();
  await page.getByText("Kendala lama.").waitFor();
  // Search and tabs are the address; the numbers come from the server.
  const tabs = page.getByRole("navigation", { name: "Saring status" });
  expect(await tabs.getByRole("link").evaluateAll((links: HTMLAnchorElement[]) => links.map((link) => [link.getAttribute("aria-label"), link.getAttribute("href")]))).toEqual([["Semua, 4 post", "/posts"], ["Terjadwal, 1 post", "/posts?status=scheduled"], ["Perlu dicek, 1 post", "/posts?status=trouble"], ["Tayang, 2 post", "/posts?status=live"]]);
  await page.getByLabel("Cari post").fill("zelda");
  await page.waitForFunction(() => (window as any).went);
  expect(await went()).toBe("/posts?q=zelda");
  await line("tayang").getByRole("button", { name: /^Opsi/ }).click();
  expect(await page.getByRole("menuitem", { name: "Buka konten" }).getAttribute("href")).toBe("/content/c_tayang?output=o");
  expect(errors).toEqual([]);
  await close();

  const nothing = await open("posts", publications({ posts: [], q: "zelda", counts: { all: 0, scheduled: 0, trouble: 0, live: 0 } }), { extra: "&path=/posts" });
  await nothing.page.getByText("Tidak ada post yang cocok.").waitFor();
  expect(await nothing.page.getByRole("link", { name: "Buat post" }).count()).toBe(1);
  await nothing.close();
  const phone = await open("posts", publications({ more: 60 }), { phone: true, extra: "&path=/posts" });
  expect(await phone.page.getByRole("link", { name: "Muat lagi" }).getAttribute("href")).toBe("/posts?n=60");
  expect([await overflow(phone.page), phone.errors]).toEqual([0, []]);
  await phone.close();
}, 90_000);

test("Publikasi: what did not go out is cancelled there, one or all of it, and Urungkan puts it back", async () => {
  const trouble = (change: object = {}) => publications({ view: "trouble", counts: { all: 6, scheduled: 1, trouble: 2, live: 3 }, posts: (publications().posts as any[]).filter((item) => ["gagal", "lama"].includes(item.id)), ...change });
  const at = (status = "trouble") => ({ extra: `&path=${encodeURIComponent(`/posts?status=${status}`)}` });
  const { page, sent, errors, close } = await open("posts", trouble(), at());
  const line = (id: string) => page.getByTestId("post-row").filter({ hasText: new RegExp(`(Judul|Caption) ${id}`) });
  // Only the platform that failed has the two answers; the one that is out has none.
  expect((await line("gagal").getByTestId("post-detail").getByRole("listitem").allInnerTexts()).map(words)).toEqual([expect.stringMatching(/^Instagram Tayang Tayang/), "Facebook Gagal Coba lagi Batalkan Halaman menolak videonya."]);
  await line("gagal").getByRole("button", { name: "Batalkan" }).click();
  await page.getByText("Post ke Facebook dibatalkan.").waitFor();
  expect(sent.at(-1)!.slice(0, 2)).toEqual(["POST", "/api/social/posts/gagal/targets/fb2/cancel"]);
  await page.getByRole("button", { name: "Urungkan" }).click();
  await page.waitForTimeout(150);
  expect(sent.at(-1)).toEqual(["POST", "/api/social/posts/restore", { targetIds: ["fb2"] }]);
  // All of it at once: asked first, as it goes past what is on the screen.
  await page.getByTestId("trouble-notice").getByRole("button", { name: "Batalkan 2 post" }).click();
  const ask = page.getByRole("alertdialog");
  expect(words(await ask.innerText())).toMatch(/^Batalkan 2 post\? .*Yang sudah tayang tetap tayang\..* Kembali Batalkan 2 post$/);
  const before = sent.length;
  await ask.getByRole("button", { name: "Kembali" }).click();
  await page.waitForTimeout(150);
  expect(sent.length).toBe(before);
  await page.getByTestId("trouble-notice").getByRole("button").click();
  await ask.getByRole("button", { name: "Batalkan 2 post" }).click();
  await page.getByText("2 post dibatalkan.").waitFor();
  expect(sent.at(-1)).toEqual(["POST", "/api/social/posts/cancel", { q: "" }]);
  expect(errors).toEqual([]);
  await close();

  // One post has its own button; the other tabs are not about this.
  for (const [data, path] of [[trouble({ counts: { all: 4, scheduled: 0, trouble: 1, live: 3 } }), at()], [publications(), at("all")]] as const) {
    const other = await open("posts", data, path);
    expect(await other.page.getByTestId("trouble-notice").count()).toBe(0);
    await other.close();
  }
  // Cancelled: said in one quiet word, the reason stays readable, nothing to press.
  const phone = await open("posts", publications({ posts: [post("batal", [target("tt", "tiktok", "cancelled", { error: "TikTok menolak post ini." })])] }), { phone: true, extra: "&path=/posts" });
  expect(words(await phone.page.getByTestId("platform-tiktok").innerText())).toBe("TikTok: Dibatalkan");
  await phone.page.getByTestId("post-row").getByRole("button", { expanded: false }).first().click();
  expect((await phone.page.getByTestId("post-detail").getByRole("listitem").allInnerTexts()).map(words)).toEqual(["TikTok Dibatalkan TikTok menolak post ini."]);
  await phone.close();
  const small = await open("posts", trouble(), { phone: true, ...at() });
  expect([await overflow(small.page), small.errors]).toEqual([0, []]);
  await small.close();
}, 90_000);

// --- Buat konten ---
const start = { templateDefaults: {}, templateUsage: {}, layerTemplates: [], disabledPlatforms: ["youtube"], workspaceTemplates: [{ id: "tmpl_classic_white_reels", name: "Classic White Reels (1080×1920)", isActive: true }, { id: "tmpl_classic_white_images", name: "Classic White", isActive: true }] };
const PNG = Buffer.from("iVBORw0KGgoAAAANSUhEUgAAAAoAAAAKCAYAAACNMs+9AAAAFUlEQVR42mP8z8BQz0AEYBxVSF+FABJADveWkH6oAAAAAElFTkSuQmCC", "base64");
const way = (mode = "") => ({ extra: `&path=${encodeURIComponent(`/content/new${mode ? `?mode=${mode}` : ""}`)}` });
const focused = (page: any) => page.evaluate(() => document.activeElement?.id ?? "");

test("Buat konten: the link is ready to type in, Enter starts, the rest is one row or one fold away", async () => {
  const { page, sent, ctx, errors, close } = await open("baru", start, way());
  expect(await focused(page)).toBe("sourceUrl");
  expect(await page.getByRole("navigation", { name: "Cara mulai lain" }).getByRole("link").evaluateAll((links: HTMLAnchorElement[]) => links.map((link) => link.getAttribute("href")))).toEqual(["/content/new?mode=upload", "/content/new?mode=template", "/content/new?mode=text"]);
  const options = page.getByTestId("new-options"), fold = page.getByText("Referensi, tipe, dan desain");
  expect(words(await page.getByTestId("options-line").innerText())).toBe("Opsional. Berita · Classic White Reels");
  expect(await page.locator("#context").count()).toBe(0);
  // An empty field is asked for; Enter in the field starts.
  await page.keyboard.press("Enter");
  await page.getByText("Masukkan link post, video, atau artikel").waitFor();
  expect(sent).toEqual([]);
  await page.locator("#sourceUrl").fill("https://x.com/akun/status/1");
  await page.keyboard.press("Enter");
  await page.waitForFunction(() => (window as any).went);
  expect(sent.map(([method, path, body]) => [method, path, body.sourceType, body.sourceUrl])).toEqual([["POST", "/api/content", "url", "https://x.com/akun/status/1"]]);
  // The fold: what is written stays, its line says so, and it is found as it was left.
  await fold.click();
  await page.locator("#context").fill("Anime: Frieren");
  await fold.click();
  expect(words(await page.getByTestId("options-line").innerText())).toBe("Referensi diisi · Berita · Classic White Reels");
  await fold.click();
  const again = await open("baru", start, { ...way(), context: ctx });
  await again.page.locator("#context").waitFor();
  expect(await options.locator("details").first().getAttribute("open")).not.toBe(null);
  expect([...errors, ...again.errors]).toEqual([]);
  await close();

  const text = await open("baru", start, way("text"));
  expect(await focused(text.page)).toBe("sourceText");
  expect(await text.page.locator("#context").count()).toBe(1);
  expect(await text.page.getByRole("link", { name: "Mulai dari link" }).getAttribute("href")).toBe("/content/new");
  await text.close();
}, 90_000);

test("Buat konten on a phone: Mulai in view, no keyboard over the page", async () => {
  const { page, errors, close } = await open("baru", start, { ...way(), phone: true });
  expect(await focused(page)).toBe("");
  const button = await page.getByRole("button", { name: "Mulai" }).boundingBox();
  expect(button.y + button.height).toBeLessThanOrEqual(844);
  const link = await page.locator("#sourceUrl").boundingBox();
  expect(link.y).toBeLessThan(300);
  await page.getByText("Referensi, tipe, dan desain").click();
  await page.locator("#context").waitFor();
  await page.mouse.wheel(0, 4000);
  await page.waitForTimeout(300);
  // At the end of the open form nothing is left behind the bar.
  const last = await page.getByTestId("new-options").boundingBox(), bar = await page.getByTestId("create-actions").boundingBox();
  expect(last.y + last.height).toBeLessThanOrEqual(bar.y + 1);
  expect([await overflow(page), errors]).toEqual([0, []]);
  await close();
}, 60_000);

test("choosing files: the app's own area, by dialog or by dragging, with each file listed and removable", async () => {
  const { page, errors, close } = await open("baru", start, way("upload"));
  const area = page.getByTestId("file-drop"), chosen = page.getByTestId("chosen-file");
  // The browser's own button is not on the screen, but the field is there for the keyboard and its label.
  expect((await page.locator("#sourceFile").boundingBox()).width).toBeLessThanOrEqual(1);
  expect((await area.boundingBox()).height).toBeGreaterThan(120);
  await page.locator("#sourceFile").setInputFiles([{ name: "satu.png", mimeType: "image/png", buffer: PNG }]);
  await chosen.first().waitFor();
  const drop = (names: Array<[string, string]>) => page.evaluate(([list, bytes]: any) => {
    const transfer = new DataTransfer();
    for (const [name, type] of list) transfer.items.add(new File([new Uint8Array(bytes)], name, { type }));
    document.querySelector('[data-testid="file-drop"]')!.dispatchEvent(new DragEvent("drop", { dataTransfer: transfer, bubbles: true, cancelable: true }));
  }, [names, [...PNG]]);
  await drop([["dua.png", "image/png"], ["lagu.mp3", "audio/mpeg"]]);
  await page.getByText("lagu.mp3 bukan jenis file yang bisa dipakai di sini.").waitFor();
  expect((await chosen.allInnerTexts()).map(words)).toEqual(["1. satu.png 78 B", "2. dua.png 78 B"]);
  await page.getByRole("button", { name: "Buat carousel" }).waitFor();
  await page.getByRole("button", { name: "Hapus satu.png" }).click();
  expect((await chosen.allInnerTexts()).map(words)).toEqual(["dua.png 78 B"]);
  await page.getByRole("button", { name: "Mulai", exact: true }).waitFor();
  // A file that misses the area does not open in the tab and take the form with it.
  expect(await page.evaluate(() => { const transfer = new DataTransfer(); transfer.items.add(new File(["x"], "x.png", { type: "image/png" })); const event = new DragEvent("drop", { dataTransfer: transfer, bubbles: true, cancelable: true }); document.body.dispatchEvent(event); return event.defaultPrevented; })).toBe(true);
  expect(errors).toEqual([]);
  await close();

  // The same area where a link failed.
  const ask = await open("ask", { contentId: "cnt_uji", reason: "Video dari X tidak bisa diambil.", context: "Isi" }, { phone: true });
  expect(await ask.page.getByTestId("source-ask-submit").isDisabled()).toBe(true);
  await ask.page.locator("#source-ask-files").setInputFiles([{ name: "a.mp4", mimeType: "video/mp4", buffer: PNG }]);
  expect(await ask.page.getByTestId("source-ask-submit").isEnabled()).toBe(true);
  expect([await overflow(ask.page), ask.errors]).toEqual([0, []]);
  await ask.close();
}, 90_000);

test("Buat post on a phone: Lanjut is in view while a long step scrolls", async () => {
  const { page, errors, close } = await open("wizard", {}, { phone: true });
  const bar = page.getByTestId("wizard-actions");
  const bottom = async () => { const box = await bar.boundingBox(); return Math.round(box.y + box.height); };
  expect(await bottom()).toBe(844);
  await page.mouse.wheel(0, 500);
  await page.waitForTimeout(200);
  expect(await bottom()).toBe(844);
  await bar.getByRole("button", { name: "Lanjut" }).click();
  await bar.getByRole("button", { name: "Kembali" }).waitFor();
  expect([await overflow(page), errors]).toEqual([0, []]);
  await close();
}, 60_000);

test("Buat post: the preview comes with the media, and under its question on a phone", async () => {
  const empty = await open("wizard", { files: [] });
  expect(await empty.page.getByRole("complementary", { name: "Pratinjau" }).count()).toBe(0);
  await empty.close();
  const wide = await open("wizard", {});
  expect(await wide.page.getByRole("complementary", { name: "Pratinjau" }).isVisible()).toBe(true);
  await wide.close();
  const { page, errors, close } = await open("wizard", { storyDefaults: { enabled: true, label: "POST BARU", hint: null, background: { kind: "blur" }, showLogo: true } }, { phone: true });
  const next = page.getByTestId("wizard-actions").getByRole("button", { name: "Lanjut" });
  for (let step = 0; step < 3; step++) await next.click();
  const question = await page.locator("#post-step-title").boundingBox(), story = await page.getByTestId("story-preview").boundingBox();
  // The question is on the first screen, the small Story right under it.
  expect(question.y).toBeLessThan(400);
  expect(story.y).toBeGreaterThan(question.y);
  expect(story.height).toBeLessThan(844 * 0.45);
  expect([await page.getByTestId("story-preview").count(), await overflow(page), errors]).toEqual([1, 0, []]);
  await close();
}, 90_000);

// --- Aset ---
const asset = (id: string) => ({ id, type: "image", role: "render", originalFilename: `${id}.png`, storageKey: `${id}.png`, sizeBytes: 2048, isStored: true, createdAt: "2026-12-20T03:00:00Z", contentId: "c", contentTitle: "Judul" });
const assets = (change: object = {}) => ({ tab: "content", filter: "all", type: "all", folder: "", sort: "newest", q: "", page: 1, pages: 1, total: 4, totalAssetCount: 4, missingCount: 0, assets: ["a", "b", "c", "d"].map(asset), items: [], trashed: [], library: { files: 12, bytes: 1_048_576, folders: [] }, trash: { files: 3, bytes: 4096, days: 30 }, localCount: 564, renderedCount: 210, totalStorageCount: 774, totalStorageBytes: 3_221_225_472, renderedFileCount: 210, renderedFileBytes: 0, canPurge: true, canDeleteRendered: true,
  heavy: { totalBytes: 524_288_000, videos: [1, 2].map((number) => ({ id: `v${number}`, contentId: "c", contentTitle: `Video besar ${number}`, size: 262_144_000, queued: false })) }, ...change });

test("Aset: the files come first on a phone, the notice is folded, Tempat sampah is in the menu", async () => {
  const { page, errors, close } = await open("aset", assets(), { phone: true, extra: "&path=/assets" });
  expect(words(await page.getByTestId("asset-totals").innerText())).toBe("3.0 GB · 564 sumber · 210 hasil render · 12 di Pustaka");
  expect((await page.getByTestId("asset-grid").boundingBox()).y).toBeLessThan(844 / 2);
  expect(await page.getByText("Video besar 1").isVisible()).toBe(false);
  await page.getByText("Video sumber besar").click();
  await page.getByText("Video besar 1").waitFor();
  expect(await page.getByRole("button", { name: "Perkecil semua (2)" }).isVisible()).toBe(true);
  expect(await page.getByRole("navigation", { name: "Bagian aset" }).getByRole("link").allInnerTexts()).toEqual(["File konten", "Pustaka"]);
  await seen(page.getByTestId("page-menu")).click();
  expect([words(await page.getByTestId("open-trash").innerText()), await page.getByTestId("open-trash").getAttribute("href")]).toEqual(["Tempat sampah 3", "/assets?tab=trash"]);
  expect([await overflow(page), errors]).toEqual([0, []]);
  await close();
  const trash = await open("aset", assets({ tab: "trash" }), { extra: "&path=/assets" });
  expect(await trash.page.getByRole("heading", { level: 1 }).innerText()).toBe("Tempat sampah");
  // The one way back: a small link above the title.
  const back = trash.page.getByTestId("back-link");
  expect([await back.innerText(), await back.getAttribute("href")]).toEqual(["Aset", "/assets"]);
  expect((await back.boundingBox()).y).toBeLessThan((await trash.page.getByRole("heading", { level: 1 }).boundingBox()).y);
  expect([await trash.page.getByTestId("trash-empty").count(), trash.errors]).toEqual([1, []]);
  await trash.close();
}, 90_000);

test("Aset on a phone: pictures three across, a tap opens the file, Pilih beberapa ticks several", async () => {
  const files = [{ ...asset("cover"), role: "cover" }, { ...asset("reels"), type: "video", duration: 91 }, { ...asset("foto"), role: "source" }, { ...asset("hilang"), isStored: false }, { ...asset("suara"), type: "audio", role: "music", duration: 30, originalFilename: "lagu-pembuka.mp3" }];
  const { page, errors, close } = await open("aset", assets({ assets: files, total: 5 }), { phone: true, extra: "&path=/assets" });
  const tiles = page.getByTestId("asset-grid").getByRole("article");
  const boxes = await Promise.all([0, 1, 2, 3].map((index) => tiles.nth(index).boundingBox()));
  expect([boxes[0].y === boxes[2].y, boxes[3].y > boxes[0].y, Math.abs(boxes[0].width - boxes[0].height) < 3]).toEqual([true, true, true]);
  // On the picture: what it is and how long. A file without a picture says its name.
  expect((await tiles.allInnerTexts()).map(words)).toEqual(["Cover", "Hasil render 1:31", "Sumber", "File hilang", "lagu-pembuka.mp3 Musik 0:30"]);
  expect([await seen(page.getByRole("checkbox")).count(), await seen(page.getByRole("link", { name: /^Download/ })).count()]).toEqual([0, 0]);
  await tiles.nth(1).getByRole("button", { name: /^Lihat detail/ }).click();
  const detail = page.getByTestId("asset-detail");
  await detail.getByRole("link", { name: "Download" }).waitFor();
  expect(await detail.getByRole("button", { name: "Hapus" }).isVisible()).toBe(true);
  await detail.getByRole("button", { name: /^(Tutup|Close)/ }).click();
  await detail.waitFor({ state: "detached" });

  await seen(page.getByTestId("page-menu")).click();
  await page.getByTestId("pick-several").click();
  expect(await seen(tiles.getByRole("checkbox")).count()).toBe(5);
  // While picking, a tap on the picture ticks it.
  await tiles.nth(0).getByRole("button").first().click();
  await tiles.nth(2).getByRole("button").first().click();
  const bar = page.getByRole("toolbar", { name: "Aksi untuk file terpilih" });
  await bar.getByText("2 dipilih").waitFor();
  expect(await detail.count()).toBe(0);
  const box = await bar.boundingBox();
  expect([Math.round(box.y + box.height), Math.round(box.width)]).toEqual([844, 390]);
  expect(new URL(await bar.getByRole("link", { name: /^Download/ }).getAttribute("href"), "http://x").searchParams.get("ids")).toBe("cover,foto");
  expect(await bar.getByRole("button", { name: "Hapus" }).isVisible()).toBe(true);
  await bar.getByRole("button", { name: "Batalkan pilihan" }).click();
  await bar.waitFor({ state: "detached" });
  expect([await seen(page.getByRole("checkbox")).count(), await overflow(page), errors]).toEqual([0, 0, []]);
  await close();

  // A computer keeps the names, Download on the card and the bar above the list.
  const wide = await open("aset", assets({ assets: files, total: 5 }), { extra: "&path=/assets" });
  const card = wide.page.getByTestId("asset-grid").getByRole("article").nth(1);
  expect([await card.getByRole("link", { name: /^Download/ }).isVisible(), await card.getByText("Hasil render").filter({ visible: true }).count()]).toEqual([true, 1]);
  await card.getByRole("checkbox").click();
  const line = wide.page.getByRole("toolbar", { name: "Aksi untuk file terpilih" });
  await line.getByText("1 dipilih").waitFor();
  expect((await line.boundingBox()).y).toBeLessThan((await card.boundingBox()).y);
  expect([words(await line.innerText()), wide.errors]).toEqual(["1 dipilih Download ZIP Hapus", []]);
  await wide.close();
}, 90_000);

test("Pustaka on a phone: files keep their names, and Unggah stands once", async () => {
  const item = (id: string) => ({ id, name: `Logo ${id}.png`, type: "image", sizeBytes: 1000, createdAt: "2026-12-20T03:00:00Z", url: "/brand/icon.svg", thumbnailUrl: "/brand/icon.svg", folder: null });
  const { page, errors, close } = await open("aset", assets({ tab: "library", assets: [], items: ["a", "b", "c"].map(item), total: 3 }), { phone: true, extra: "&path=/assets?tab=library" });
  expect((await page.getByTestId("asset-grid").getByRole("article").allInnerTexts()).map(words)).toEqual(["Logo a.png", "Logo b.png", "Logo c.png"]);
  expect(await seen(page.getByRole("button", { name: /Unggah/ })).count()).toBe(1);
  expect([await overflow(page), errors]).toEqual([0, []]);
  await close();
  // An empty one has the place to add the first.
  const empty = await open("aset", assets({ tab: "library", assets: [], items: [], total: 0 }), { phone: true, extra: "&path=/assets?tab=library" });
  expect((await empty.page.getByRole("button", { name: /Unggah file/ }).boundingBox()).width).toBeGreaterThan(300);
  await empty.close();
}, 60_000);
