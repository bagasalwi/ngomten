import { afterAll, beforeAll, expect, test } from "bun:test";
import { createRequire } from "node:module";
import { readFile, unlink, writeFile } from "node:fs/promises";
import { resolve } from "node:path";
import { viteAliases } from "./helpers/vite-aliases";
const { chromium } = createRequire(new URL("../apps/web/package.json", import.meta.url))("playwright");

/** Step 4 of the front-end audit (docs/audit-frontend-2026-12-23.md): Template, Bank template, Profil caption, Pengaturan sistem, Brand and the App Admin's lists, one look and short on a phone. */
const PORT = 3162, NAME = "one-system-validation";
const root = resolve("apps/web"), files: string[] = [];
const base = `http://127.0.0.1:${PORT}/${NAME}.html`;
let server: any, browser: any;

beforeAll(async () => {
  const write = async (ext: string, body: string) => { const file = resolve(root, `${NAME}.${ext}`); files.push(file); await writeFile(file, body); return file; };
  const stores = await write("stores.ts", `import { writable } from "svelte/store"; export const navigating = writable(null); export const updated = { ...writable(false), check: async () => false }; export const page = writable({ data: { user: { role: "admin" }, workspace: { id: "ws_uji", name: "Workspace uji", slug: "uji" }, workspaceRole: "admin", isAppAdmin: true, timeZone: "Asia/Jakarta" }, url: new URL("http://localhost/"), params: {}, route: { id: "" }, state: {}, form: null, status: 200, error: null });`);
  const nav = await write("nav.ts", "export const goto = async (to: string) => { (window as any).went = to; }; export const invalidateAll = async () => { (window as any).refreshed = ((window as any).refreshed ?? 0) + 1; }; export const invalidate = async () => {}; export const beforeNavigate = () => {}; export const afterNavigate = () => {}; export const replaceState = () => {}; export const pushState = () => {}; export const onNavigate = () => {};");
  await write("vite.ts", `import { defineConfig } from "vite"; import { svelte } from "@sveltejs/vite-plugin-svelte"; import tailwindcss from "@tailwindcss/vite"; export default defineConfig({publicDir:"static",plugins:[tailwindcss(),svelte({configFile:false})],resolve:{alias:${JSON.stringify({ ...viteAliases(root), "$app/stores": stores, "$app/navigation": nav })}},server:{host:"127.0.0.1",port:${PORT},strictPort:true,fs:{allow:["../.."]}},cacheDir:"node_modules/.vite-${NAME}"});`);
  await write("html", `<html><head><meta name="viewport" content="width=device-width,initial-scale=1"></head><body class="px-4 py-4"><div id="app"></div><script type="module" src="/${NAME}.ts"></script></body></html>`);
  const seed = JSON.parse(await readFile("packages/database/seeds/templates.json", "utf8")).templates.map((row: any) => ({ id: row.id, name: row.name, type: row.type }));
  await write("ts", `
    import { mount } from 'svelte';
    import { DEFAULT_BRAND_KIT, DESIGN_PRESETS, EMPTY_BRAND } from '@ngomten/template-engine'; import { DEFAULT_BANNED_PHRASES } from '@ngomten/caption-engine';
    import { CONTENT_TYPE_IDS, DEFAULT_CONTENT_TYPES } from '@ngomten/caption-engine/src/content-types'; import { DEFAULT_WORK_KINDS, WORK_KIND_IDS } from '@ngomten/caption-engine/src/work-kinds'; import { defaultEditorialSwitches } from '@ngomten/caption-engine/src/editorial-rules';
    import Templates from './src/routes/templates/+page.svelte'; import Bank from './src/routes/template-bank/+page.svelte'; import Captions from './src/routes/caption-profiles/+page.svelte'; import Jobs from './src/routes/jobs/+page.svelte'; import Nodes from './src/routes/render-nodes/+page.svelte'; import Drafts from './src/routes/source-drafts/+page.svelte'; import Settings from './src/routes/settings/+page.svelte'; import Brand from './src/routes/brand/+page.svelte';
    import StepBar from './src/lib/components/StepBar.svelte'; import ConfirmHost from './src/lib/components/ConfirmHost.svelte'; import { Toaster } from './src/lib/components/ui/sonner/index.js'; import './src/app.css';
    const seed = ${JSON.stringify(seed)}, query = new URLSearchParams(location.search), view = query.get('view')!, props = JSON.parse(query.get('props') || '{}');
    if (query.has('dark')) document.documentElement.classList.add('dark');
    const design = (id: string, name: string, format: string, n = 0) => ({ id, name, doc: (DESIGN_PRESETS[n] as any).make(format), updatedAt: '2026-12-01' });
    const row = (item: any, sort: number) => ({ ...item, bankName: item.name, displayName: null, isActive: true, bankActive: true, isEnabled: true, sort, defaultConfig: {}, hasSavedDefault: false, workspaceCount: 1 });
    const make: Record<string, () => any> = {
      templates: () => ({ templates: seed.filter((item: any) => !item.id.startsWith('tmpl_layers')).slice(0, 12).map(row), layerTemplates: [design('r1', 'Kaca · Lembar (Reels)', '9:16'), design('p1', 'Kaca · Lembar (Post)', '4:5'), design('p2', 'Poster malam', '4:5', 1)] }),
      bank: () => ({ templates: seed.map(row).map((item: any, i: number) => ({ ...item, isActive: i !== 2 })) }),
      captions: () => ({ learning: { on: true, count: 12, titles: ['**Trailer Baru Kagurabachi** Dijadwalkan Tayang April 2027', 'MAPPA Rilis Video Spesial'] }, profiles: [{ id: 'p', name: 'Caption berita', trigger: 'CAPTION', language: 'id', version: 2, isActive: true, description: 'Untuk berita', systemPrompt: 'Tulis.', formatInstruction: 'Tiga paragraf', styleInstruction: '', footerInstruction: '', disclaimer: '' }], captionStyle: null, firstCaption: 'auto',
        presets: Object.fromEntries(CONTENT_TYPE_IDS.map((id) => [id, { ...DEFAULT_CONTENT_TYPES[id] }])), kinds: Object.fromEntries(WORK_KIND_IDS.map((id) => [id, { guidance: DEFAULT_WORK_KINDS[id].guidance, hashtags: DEFAULT_WORK_KINDS[id].hashtags }])),
        rules: { banned: ['gempar'], examples: [{ id: 'e', headline: 'Contoh', caption: 'Isi contoh', type: null, kind: null }], editorial: defaultEditorialSwitches(), franchises: [] }, defaultBanned: [...DEFAULT_BANNED_PHRASES] }),
      settings: () => ({ aiConfig: { provider: 'anthropic', apiBaseUrl: 'https://api.anthropic.com/v1', model: 'claude-opus-5-5', temperature: 0.7, maxTokens: 4096, webSearch: true, hasApiKey: true, hasSearchApiKey: true, ready: true },
        transcriptionConfig: { provider: 'whisper-local', localModel: 'small', language: '' }, whisperModels: ['small'], mail: { enabled: true, host: 'mail.contoh.com', port: 465, secure: true, from: 'Ngomten <no-reply@contoh.com>' }, security: { requireTwoFactorForAdmins: false }, envConfig: { publicAppUrl: 'https://konten.contoh.com' } }),
      brand: () => ({ savedBrand: { ...EMPTY_BRAND, name: 'Workspace uji', ...query.has('empty') ? {} : { primaryLogoUrl: '/brand/icon.svg', mascotUrl: '/brand/icon.svg', instagram: '@uji', website: 'contoh.com', watermark: 'UJI', category: 'Info', accent: '#AD171C', ink: '#000000' } },
        kits: query.has('empty') ? [] : [{ id: 'k', name: 'Rubrik uji', isDefault: true, config: DEFAULT_BRAND_KIT }, { id: 'k2', name: 'Kampanye', isDefault: false, config: DEFAULT_BRAND_KIT }], loadError: '', brandKit: DEFAULT_BRAND_KIT, tab: query.get('tab') ?? 'identitas', fonts: [] }),
      drafts: () => ({ drafts: [], total: 0, monitorId: '', monitors: [{ id: 'm', label: 'Kabar', inbox: 3 }], canManageSources: true, paused: false, templates: [], topics: [] }),
    };
    const views: any = { templates: Templates, bank: Bank, captions: Captions, jobs: Jobs, nodes: Nodes, drafts: Drafts, settings: Settings, brand: Brand, steps: StepBar };
    mount(Toaster, { target: document.body }); mount(ConfirmHost, { target: document.body });
    mount(views[view], { target: document.getElementById('app')!, props: view === 'steps' ? { steps: ['Nama', 'Logo', 'Warna', 'Font', 'Desain', 'Caption', 'Selesai'].map((label) => ({ id: label, label })), current: 1, onselect: (index: number) => ((window as any).step = index) } : { data: { ...make[view]?.(), ...props } } });
  `);
  server = Bun.spawn([process.execPath, "x", "vite", "--config", `${NAME}.vite.ts`], { cwd: root, stdout: "ignore", stderr: "ignore" });
  browser = await chromium.launch({ headless: true, ...(process.env.CHROME_PATH ? { executablePath: process.env.CHROME_PATH } : {}), args: ["--no-sandbox"] });
  for (let attempt = 0; attempt < 80; attempt++) { try { if ((await fetch(base)).ok) break; } catch {} await Bun.sleep(500); }
}, 60_000);
afterAll(async () => { await browser?.close(); server?.kill(); for (const file of files) await unlink(file).catch(() => {}); });

async function open(view: string, { props = {}, width = 1280, height = 900, ready = "h1", query = "", api = {} }: { props?: object; width?: number; height?: number; ready?: string; query?: string; api?: Record<string, object> } = {}) {
  const phone = width < 768;
  const context = await browser.newContext({ viewport: { width, height }, isMobile: phone, hasTouch: phone, permissions: ["clipboard-read", "clipboard-write"] });
  const sent: Array<[string, string, any]> = [], errors: string[] = [];
  const page = await context.newPage();
  page.on("pageerror", (error: Error) => errors.push(error.message));
  await page.route("**/api/**", (route: any) => { const request = route.request(); if (request.method() !== "GET") sent.push([request.method(), new URL(request.url()).pathname, request.postDataJSON()]); const own = api[new URL(request.url()).pathname]; return route.fulfill({ json: own ? own : view === "captions" ? { presets: {}, kinds: {}, rules: { banned: [] } } : { template: { id: "baru" }, items: [], total: 0 } }); });
  await page.goto(`${base}?view=${view}&props=${encodeURIComponent(JSON.stringify(props))}${query}`);
  await page.locator(ready).first().waitFor({ timeout: 40_000 }).catch((error: Error) => { throw new Error(`${error.message}\n${errors.join("\n")}`); });
  return { page, sent, errors, close: () => context.close() };
}
const words = (text: string) => text.replace(/\s+/g, " ").trim();
const overflow = (page: any) => page.evaluate(() => document.documentElement.scrollWidth - innerWidth);
const screens = (page: any) => page.evaluate(() => document.documentElement.scrollHeight / innerHeight);
/** Waits until `read` gives `want` (a scroll, a fade), and fails with what it was. */
async function until(what: string, read: () => Promise<unknown>, want: unknown) { let last: unknown; for (let i = 0; i < 60; i++) { last = await read(); if (Bun.deepEquals(last, want)) return; await Bun.sleep(50); } throw new Error(`${what}: ${JSON.stringify(last)}`); }

test("Template: one card per design with a tag per size, one ⋯ each, and a click opens it", async () => {
  const { page, sent, errors, close } = await open("templates");
  const cards = page.getByTestId("template-cards").getByRole("article"), kaca = page.getByRole("article", { name: "Kaca · Lembar", exact: true });
  expect(await cards.count()).toBe(14);
  expect((await page.getByRole("group", { name: "Jenis template" }).getByRole("button").allInnerTexts()).map(words)).toEqual(["Semua 14", "Buatan 2", "Bawaan 12"]);
  // Post and Reels on one card; each tag opens its own size, the card the first.
  expect(await kaca.getByRole("link").evaluateAll((links: HTMLAnchorElement[]) => links.map((link) => [link.innerText, link.getAttribute("href")]))).toEqual([["Kaca · Lembar", "/templates/builder/p1"], ["Post 4:5", "/templates/builder/p1"], ["Reels 9:16", "/templates/builder/r1"]]);
  const box = (await kaca.boundingBox())!;
  expect(await page.evaluate(([x, y]: number[]) => (document.elementFromPoint(x, y)?.closest("a") as HTMLAnchorElement)?.getAttribute("href"), [box.x + box.width / 2, box.y + 60])).toBe("/templates/builder/p1");
  expect(await cards.evaluateAll((all: HTMLElement[]) => Math.max(...all.map((card) => card.querySelectorAll('button[aria-haspopup="menu"]').length)))).toBe(1);

  await kaca.getByRole("button", { name: "Opsi Kaca · Lembar" }).click();
  expect((await page.getByRole("menuitem").allInnerTexts()).map(words)).toEqual(["Buat konten", "Edit Post 4:5", "Edit Reels 9:16", "Duplikat", "Buat versi Post 1:1", "Hapus"]);
  await page.getByRole("menuitem", { name: "Buat versi Post 1:1" }).click();
  await page.getByText("“Kaca · Lembar (1:1)” dibuat.").waitFor();
  expect([sent.at(-1)![0], sent.at(-1)![1], sent.at(-1)![2].name, sent.at(-1)![2].doc.format]).toEqual(["POST", "/api/layer-templates", "Kaca · Lembar (1:1)", "1:1"]);
  await kaca.getByRole("button", { name: "Opsi Kaca · Lembar" }).click();
  await page.getByRole("menuitem", { name: "Duplikat" }).click();
  await page.getByText("“Kaca · Lembar salinan” dibuat.").waitFor();
  expect(sent.slice(-2).map((call) => call[2].name).sort()).toEqual(["Kaca · Lembar salinan (Post)", "Kaca · Lembar salinan (Reels)"]);

  // Deleting asks which size; only what is ticked goes.
  await kaca.getByRole("button", { name: "Opsi Kaca · Lembar" }).click();
  await page.getByRole("menuitem", { name: "Hapus" }).click();
  const dialog = page.getByTestId("design-delete");
  await dialog.getByLabel("Post 4:5").click();
  await dialog.getByRole("button", { name: "Hapus template" }).click();
  await page.getByText("“Kaca · Lembar” Reels 9:16 dihapus.").waitFor();
  expect(sent.at(-1)!.slice(0, 2)).toEqual(["DELETE", "/api/layer-templates/r1"]);

  // Search finds a name or a size; the parts and the format narrow it.
  await page.getByRole("searchbox", { name: "Cari template" }).fill("reels 9:16");
  expect(await kaca.count()).toBe(1);
  expect(await page.getByRole("article", { name: "Poster malam" }).count()).toBe(0);
  await page.getByRole("searchbox", { name: "Cari template" }).fill("tidak ada");
  await page.getByText("Tidak ada template yang cocok.").waitFor();
  await page.getByRole("button", { name: "Tampilkan semua" }).click();
  await page.getByRole("group", { name: "Jenis template" }).getByRole("button", { name: /Bawaan/ }).click();
  expect(await cards.count()).toBe(12);
  // One of the bank's opens large, with the way to use it.
  await cards.first().getByRole("button").first().click();
  await page.getByTestId("template-detail").getByRole("link", { name: "Buat konten" }).waitFor();
  expect(errors).toEqual([]);
  await close();

  // A phone: three pictures across, and a tap shows the design large. The builder is for a computer.
  const phone = await open("templates", { width: 375, height: 667 });
  const boxes = await Promise.all([0, 1, 2, 3].map((index) => phone.page.getByRole("article").nth(index).boundingBox()));
  expect([boxes[0]!.y === boxes[2]!.y, boxes[3]!.y > boxes[0]!.y, await overflow(phone.page), (await screens(phone.page)) < 2]).toEqual([true, true, 0, true]);
  const tile = phone.page.getByRole("article", { name: "Kaca · Lembar" });
  expect(words(await tile.innerText())).toBe("Kaca · Lembar Post, Reels");
  await tile.getByRole("link", { name: "Kaca · Lembar" }).click();
  const large = phone.page.getByTestId("template-detail");
  await large.waitFor();
  const links = () => large.getByRole("link").evaluateAll((all: HTMLAnchorElement[]) => all.map((link) => [link.innerText.trim(), link.getAttribute("href")]));
  expect(await links()).toEqual([["Edit", "/templates/builder/p1"], ["Buat konten", "/content/new?mode=template&layer=p1"]]);
  await large.getByRole("button", { name: "Reels 9:16" }).click();
  expect(await links()).toEqual([["Edit", "/templates/builder/r1"], ["Buat konten", "/content/new?mode=template&layer=r1"]]);
  await large.getByRole("button", { name: "Tutup", exact: true }).first().click();
  await large.waitFor({ state: "detached" });
  // Everything else is still in the one "⋯", in thumb size.
  const more = tile.getByRole("button", { name: "Opsi Kaca · Lembar" });
  await more.click();
  await phone.page.getByRole("menuitem", { name: "Duplikat" }).waitFor();
  expect([await overflow(phone.page), phone.errors]).toEqual([0, []]);
  await phone.close();
}, 120_000);

test("Bank template: a search, small cards, Ganti nama in ⋯; on a phone the families are rows", async () => {
  const { page, sent, errors, close } = await open("bank");
  await page.getByRole("searchbox", { name: "Cari template" }).fill("tmpl_reels_card");
  const card = page.getByRole("article");
  expect(await card.count()).toBe(1);
  await card.getByRole("switch", { name: "Aktif di bank" }).click();
  expect(sent.at(-1)).toEqual(["PATCH", "/api/template-bank/tmpl_reels_card", { isActive: false }]);
  await card.getByRole("button", { name: /^Opsi/ }).click();
  expect((await page.getByRole("menuitem").allInnerTexts()).map(words)).toEqual(["Ganti nama", "Salin ID"]);
  await page.getByRole("menuitem", { name: "Ganti nama" }).click();
  await page.getByLabel("Nama", { exact: true }).fill("Kartu");
  await page.getByRole("button", { name: "Simpan nama" }).click();
  await page.getByText("Nama di bank disimpan.").waitFor();
  expect(sent.at(-1)).toEqual(["PATCH", "/api/template-bank/tmpl_reels_card", { name: "Kartu" }]);
  await page.getByRole("searchbox", { name: "Cari template" }).fill("");
  await page.getByRole("group", { name: "Status di bank" }).getByRole("button", { name: /Mati/ }).click();
  expect(await card.count()).toBe(1);
  expect(errors).toEqual([]);
  await close();
  const phone = await open("bank", { width: 375, height: 667 });
  expect([await phone.page.getByRole("article").count(), (await screens(phone.page)) < 2, await overflow(phone.page)]).toEqual([0, true, 0]);
  await phone.page.getByRole("button", { name: /^Cahaya/ }).click();
  expect(await phone.page.getByRole("article").count()).toBeGreaterThan(10);
  await phone.close();
}, 90_000);

test("Profil caption: a list of settings on a phone, folded rows for each type, and Simpan only when something changed", async () => {
  const phone = await open("captions", { width: 375, height: 667 });
  const heads = phone.page.locator('#app [data-slot="card"]');
  expect((await heads.allInnerTexts()).map(words)).toEqual(["Caption berita Dipakai untuk caption", "Caption pertama Pilih otomatis", "Belajar dari hasil editan 12 judul", "Gaya awal di editor Ikut tipe konten", "Tipe konten 3 tipe", expect.stringMatching(/^Jenis karya \d+ jenis$/), "Larangan dan contoh 1 contoh disetujui", expect.stringMatching(/^Aturan redaksi \d+ aturan$/), "Hak cipta per franchise Belum ada"]);
  expect([(await screens(phone.page)) < 2, await overflow(phone.page)]).toEqual([true, 0]);
  await phone.page.getByRole("button", { name: "Caption pertama" }).click();
  await phone.page.getByRole("radio", { name: "Tampilkan 3 pilihan" }).click();
  await phone.page.getByText("Konten baru menampilkan 3 pilihan caption.").waitFor();
  expect(phone.sent.at(-1)).toEqual(["PATCH", "/api/workspace-prefs", { firstCaption: "choose" }]);
  // Belajar dari hasil editan: on, with the titles it follows (bold parts drawn), and off with one tap.
  await phone.page.getByRole("button", { name: "Belajar dari hasil editan" }).click();
  expect(await phone.page.getByTestId("learning").locator("li strong").innerText()).toBe("Trailer Baru Kagurabachi");
  await phone.page.getByRole("switch", { name: "Pakai konten yang sudah dirender sebagai contoh" }).click();
  await phone.page.getByText("Draft berikutnya tidak lagi meniru hasil editan.").waitFor();
  expect(phone.sent.at(-1)).toEqual(["PATCH", "/api/workspace-prefs", { learnFromEdits: false }]);
  await phone.close();

  const { page, sent, errors, close } = await open("captions");
  // A computer shows every card open; a type is one row until it is wanted.
  expect(await page.getByLabel("Larangan (satu per baris)").isVisible()).toBe(true);
  const row = page.getByTestId("preset-news"), save = page.getByRole("button", { name: "Simpan tipe konten" });
  expect([await row.getByLabel("Aturan caption").isVisible(), await save.isDisabled(), await row.getByText("Diubah").count()]).toEqual([false, true, 0]);
  await row.locator("summary").click();
  await row.getByLabel("Aturan caption").fill("Singkat saja.");
  expect([await save.isEnabled(), await row.getByText("Diubah").isVisible()]).toEqual([true, true]);
  // Black is what is left to do: the save buttons without a change are quiet.
  const ink = () => page.locator("button").evaluateAll((all: HTMLElement[]) => { const probe = document.createElement("i"); probe.style.background = "var(--primary)"; document.body.append(probe); const color = getComputedStyle(probe).backgroundColor; return all.filter((button) => getComputedStyle(button).backgroundColor === color && !button.matches('[role="switch"]')).map((button) => button.innerText.trim()); });
  // The colour fades in: read it once it has settled.
  for (let i = 0; i < 20 && !(await ink()).length; i++) await Bun.sleep(50);
  expect(await ink()).toEqual(["Simpan tipe konten"]);
  await save.click();
  await page.getByText("Tipe konten disimpan.").waitFor();
  expect(sent.at(-1)![2].presets.news.caption).toBe("Singkat saja.");
  expect(await save.isDisabled()).toBe(true);
  await row.getByRole("button", { name: "Kembalikan bawaan" }).click();
  expect(await row.getByText("Diubah").count()).toBe(0);
  expect(errors).toEqual([]);
  await close();
}, 90_000);

/** What the two cards of Pengaturan sistem that ask the server get to hear. */
const STORAGE = { active: "local", source: "local", env: null, saved: null, bucketUsed: false, secretsReady: true, localDir: "/var/lib/uji/uploads", local: { files: 1262, bytes: 3_973_000_000 }, migration: { phase: "idle", total: 0, done: 0, copied: 0, skipped: 0, failed: 0, bytesTotal: 0, bytesDone: 0, failures: [], interrupted: false }, updatedAt: null };
const UPDATE = { enabled: true, unavailable: "", branch: "main", current: { hash: "abc1234", subject: "Versi uji", date: "2026-12-20T10:00:00+07:00" }, checked: true, checkError: "", incoming: [], ahead: 0, dirty: false, migrations: [], runningJobs: 0, run: null, log: "" };
const serverSays = (storage: object = {}, update: object = {}) => ({ "/api/settings/storage": { ...STORAGE, ...storage }, "/api/settings/update": { ...UPDATE, ...update } });
/** Every card on the page as a person sees it: what is folded is not in it, nor a card of the other tab. */
const cards = async (page: any) => (await page.locator('#app [data-slot="card"]').evaluateAll((all: HTMLElement[]) => all.filter((card) => card.getClientRects().length).map((card) => card.innerText))).map(words);
/** The cards whose rows are open on a phone. */
const opened = (page: any) => page.locator('#app [data-slot="card"] button[aria-expanded="true"]').evaluateAll((all: HTMLElement[]) => all.map((button) => button.getAttribute("aria-label")));
/** On the screen, and not under the phone's bar at the top. */
const inView = (locator: any) => locator.evaluate((element: HTMLElement) => { const box = element.getBoundingClientRect(); return box.height > 0 && box.top >= 56 && box.bottom <= innerHeight; });

test("Pengaturan sistem: on a phone a list of seven settings with how each stands, and what is filled in stays when folded", async () => {
  const { page, sent, errors, close } = await open("settings", { width: 375, height: 667, api: { ...serverSays(), "/api/settings/ai": { success: true, config: { provider: "groq", apiBaseUrl: "https://api.groq.com/openai/v1", model: "llama-3.3-70b-versatile", temperature: 0.7, maxTokens: 4096, webSearch: true, hasApiKey: true, hasSearchApiKey: true, ready: true } } } });
  await page.getByText("Versi terbaru", { exact: true }).waitFor();
  await page.getByText("Disk server").first().waitFor();
  expect(await cards(page)).toEqual(["AI untuk caption Anthropic aktif", "Transkripsi audio whisper.cpp lokal", "Akun & keamanan Email aktif", "Penyimpanan Disk server", "Akses media konten.contoh.com", "Pembaruan aplikasi Versi terbaru", "Kelola data Zona berbahaya"]);
  expect([(await screens(page)) < 1.4, await overflow(page), await opened(page)]).toEqual([true, 0, []]);

  const storage = page.getByRole("button", { name: "Penyimpanan", exact: true }), bucket = page.getByLabel("Nama bucket");
  await storage.click();
  await bucket.fill("uji-bucket");
  await storage.click();
  expect([await bucket.isVisible(), await opened(page)]).toEqual([false, []]);
  await storage.click();
  expect([await bucket.inputValue(), await bucket.isVisible(), await overflow(page)]).toEqual(["uji-bucket", true, 0]);
  await storage.click();

  // The line under the title says what is saved, not what is being chosen.
  await page.getByRole("button", { name: "AI untuk caption", exact: true }).click();
  await page.getByRole("button", { name: /^Groq/ }).click();
  await page.getByLabel("API key / secret token").fill("gsk_uji");
  expect(await page.getByText("Anthropic aktif").isVisible()).toBe(true);
  await page.getByRole("button", { name: "Simpan konfigurasi AI" }).click();
  await page.getByText("Groq aktif").waitFor();
  expect(sent.at(-1)!.slice(0, 2)).toEqual(["POST", "/api/settings/ai"]);
  // The key is on the server now: the field is empty again and says so.
  expect(await page.getByLabel("API key / secret token").evaluate((input: HTMLInputElement) => [input.value, input.placeholder])).toEqual(["", "Tersimpan"]);
  expect(errors).toEqual([]);
  await close();
}, 90_000);

test("Pengaturan sistem: a link into a folded card opens it there, and work going on is open by itself", async () => {
  const linked = await open("settings", { width: 375, height: 667, api: serverSays(), query: "#ai-web-search" });
  await linked.page.getByRole("switch", { name: /Riset dengan pencarian web/ }).waitFor();
  await until("the switch is on the screen", () => inView(linked.page.locator("#ai-web-search")), true);
  expect(await opened(linked.page)).toEqual(["AI untuk caption"]);
  // A link on the page itself.
  await linked.page.evaluate(() => { location.hash = "storage-title"; });
  await linked.page.getByLabel("Nama bucket").waitFor();
  await until("the card is on the screen", () => inView(linked.page.locator("#storage-title")), true);
  await linked.close();

  const run = { state: "running", step: "build", message: "", from: "a", to: "b", backup: "", migrations: [], rolledBack: false, startedAt: "2026-12-23T10:00:00+07:00", finishedAt: null };
  const busy = await open("settings", { width: 375, height: 667, api: serverSays({ active: "s3", source: "settings", saved: { provider: "r2", endpoint: "https://x.r2.contoh.com", region: "auto", bucket: "uji", accessKeyId: "ab…cd", publicUrlBase: "", hasSecret: true }, migration: { ...STORAGE.migration, phase: "copying", total: 10, done: 4 } }, { run }) });
  await busy.page.getByText("Membangun aplikasi").waitFor();
  await busy.page.getByText(/^Menyalin 4 dari 10 file/).waitFor();
  expect(await opened(busy.page)).toEqual(["Penyimpanan", "Pembaruan aplikasi"]);
  expect((await cards(busy.page))[0]).toBe("AI untuk caption Anthropic aktif");
  await busy.close();

  // What could not be asked says so in its row, and AI without a key is the one that stands out.
  const broken = await open("settings", { width: 375, height: 667, api: { "/api/settings/update": UPDATE }, props: { aiConfig: { provider: "sumopod", ready: false, hasApiKey: false } } });
  await broken.page.route("**/api/settings/storage", (route: any) => route.fulfill({ status: 500, json: {} }));
  await broken.page.reload();
  await broken.page.getByText("Tidak bisa dimuat", { exact: true }).waitFor();
  expect((await cards(broken.page)).slice(0, 4)).toEqual(["AI untuk caption Belum diatur", "Transkripsi audio whisper.cpp lokal", "Akun & keamanan Email aktif", "Penyimpanan Tidak bisa dimuat"]);
  expect(await broken.page.getByRole("region", { name: "AI untuk caption" }).locator(".bg-amber-500").count()).toBe(1);
  await broken.close();
}, 90_000);

test("Pengaturan sistem on a computer: every card open, how it stands at the right of its title", async () => {
  const { page, errors, close } = await open("settings", { width: 1280, api: serverSays() });
  await page.getByText("Versi terbaru", { exact: true }).waitFor();
  expect([await page.getByLabel("Model AI").isVisible(), await page.getByLabel("Nama bucket").isVisible(), await page.getByRole("button", { name: "Kirim email uji ke saya" }).isVisible()]).toEqual([true, true, true]);
  expect(await page.locator("#app button[aria-expanded]").evaluateAll((all: HTMLElement[]) => all.filter((button) => button.offsetParent).length)).toBe(0);
  const [title, status, card] = await Promise.all([page.locator("#ai-settings-title"), page.getByText("Anthropic aktif"), page.getByRole("region", { name: "AI untuk caption" })].map((part: any) => part.boundingBox()));
  expect([Math.abs(status.y - title.y) < 8, card.x + card.width - (status.x + status.width) < 30]).toEqual([true, true]);
  expect(errors).toEqual([]);
  await close();
}, 90_000);

test("Brand on a phone: rows that say what is filled in, a dot on what is missing, and the example within reach", async () => {
  const { page, errors, close } = await open("brand", { width: 375, height: 667 });
  expect((await cards(page)).slice(0, 4)).toEqual(["Logo Logo utama", "Gambar untuk desain tertentu 1 pose maskot", "Akun media sosial Instagram, Website", "Teks brand 2 dari 5 diisi"]);
  expect([(await screens(page)) < 2, await overflow(page), await opened(page)]).toEqual([true, 0, []]);
  await page.getByRole("button", { name: "Akun media sosial", exact: true }).click();
  await page.getByLabel("TikTok").fill("@uji");
  await page.getByRole("button", { name: "Akun media sosial", exact: true }).click();
  // The row follows the draft; the bar at the bottom saves it.
  expect((await cards(page))[2]).toBe("Akun media sosial Instagram, TikTok, Website");
  expect(await page.getByRole("region", { name: "Simpan brand" }).isVisible()).toBe(true);
  await page.getByRole("tab", { name: /Gaya/ }).click();
  expect((await cards(page)).slice(0, 3)).toEqual(["Palet brand 2 warna", "Brand kit Default: Rubrik uji", "Font sendiri Belum ada"]);
  expect([(await screens(page)) < 2, await overflow(page)]).toEqual([true, 0]);
  await page.getByRole("button", { name: "Brand kit", exact: true }).click();
  expect([await page.getByRole("article").count(), await page.getByRole("button", { name: "Brand kit baru" }).isVisible(), await overflow(page)]).toEqual([2, true, 0]);
  // The buttons of a card do not fold it.
  await page.getByRole("button", { name: "Brand kit baru" }).click();
  await page.getByRole("dialog", { name: "Brand kit baru" }).waitFor();
  expect(errors).toEqual([]);
  await close();

  const empty = await open("brand", { width: 375, height: 667, query: "&empty#brand-texts" });
  await empty.page.getByLabel("Topik konten").waitFor();
  expect(await opened(empty.page)).toEqual(["Teks brand"]);
  expect((await cards(empty.page)).slice(0, 3)).toEqual(["Logo Belum ada", "Gambar untuk desain tertentu Belum ada, opsional", "Akun media sosial Belum ada"]);
  const dots = (name: string) => empty.page.getByRole("region", { name, exact: true }).locator(".bg-amber-500").count();
  expect([await dots("Logo"), await dots("Gambar untuk desain tertentu"), await dots("Akun media sosial")]).toEqual([1, 0, 1]);
  await empty.page.getByRole("tab", { name: /Gaya/ }).click();
  await empty.page.getByRole("button", { name: "Font sendiri", exact: true }).click();
  // One way to add the first of something, in the empty place itself.
  expect(await empty.page.getByRole("button", { name: "Unggah font" }).count()).toBe(1);
  await empty.close();
}, 90_000);

test("Antrean proses: one row per content with how it stands, its steps inside, a failure open by itself", async () => {
  const job = (id: string, change: object) => ({ id, type: "video.render", status: "completed", attempt: 1, maxAttempt: 3, error: null, createdAt: "2026-12-23T08:00:00Z", completedAt: null, title: "Trailer Zelda tayang", workspace: "Mokusei", contentId: "c1", target: "", ...change });
  const jobs = [
    job("job_5", { type: "publication.facebook", createdAt: "2026-12-23T08:04:00Z", status: "failed", attempt: 3, error: "HTTP 500" }), job("job_4", { type: "source-monitor.poll", createdAt: "2026-12-23T08:03:00Z", title: null, workspace: null, contentId: null }),
    job("job_3", { createdAt: "2026-12-23T08:02:00Z", title: "Wawancara sutradara", contentId: "c2" }), job("job_2", { createdAt: "2026-12-23T08:01:00Z" }), job("job_1", { type: "caption.generate", title: "Wawancara sutradara", contentId: "c2" }),
  ];
  const { page, sent, errors, close } = await open("jobs", { width: 375, height: 667, props: { jobs } });
  const rows = page.getByTestId("job-row");
  const heads = async () => (await rows.locator("summary").allInnerTexts()).map(words);
  expect(await heads()).toEqual(["Trailer Zelda tayang 23 Des, 15.04 · 2 proses · Mokusei Gagal", "Cek sumber otomatis 23 Des, 15.03 Selesai", "Wawancara sutradara 23 Des, 15.02 · 2 proses · Mokusei Selesai"]);
  // What failed is open: which step, the server's words and the way on.
  expect((await rows.first().getByTestId("job-step").allInnerTexts()).map(words)).toEqual(["Render video 23 Des, 15.01 · job_2 Selesai", "Publikasi ke Facebook 23 Des, 15.04 · percobaan 3 dari 3 · job_5 Gagal HTTP 500 Coba lagi"]);
  expect([await page.getByText("job_1").isVisible(), await overflow(page)]).toEqual([false, 0]);
  await rows.nth(2).locator("summary").click();
  expect((await rows.nth(2).getByTestId("job-step").allInnerTexts()).map(words)).toEqual(["Buat caption 23 Des, 15.00 · job_1 Selesai", "Render video 23 Des, 15.02 · job_3 Selesai"]);
  await rows.first().getByRole("button", { name: "Coba lagi" }).click();
  expect(sent).toEqual([["POST", "/api/jobs", { jobId: "job_5" }]]);
  expect([await overflow(page), errors]).toEqual([0, []]);
  await close();
}, 60_000);

test("Mesin render: the rows stack and every button stays on the screen", async () => {
  const props = { serverUrl: "https://uji.test", ffmpegInstall: { windows: "winget install Gyan.FFmpeg", linux: "sudo apt install ffmpeg", macos: "brew install ffmpeg" }, downloads: [{ file: "a.exe", label: "Windows (x64)", os: "windows", arch: "x64", version: "1.1.0", size: 90_000_000 }],
    nodes: [{ id: "n", name: "PC Studio yang namanya cukup panjang", platform: "win32-x64", version: "1.1.0", cores: 12, ffmpeg: "ffmpeg version 9.0.2-full_build Copyright (c) 2000-2026 the FFmpeg developers", tasksDone: 4, lastSeenAt: "2026-12-22T08:00:00Z", createdAt: "2026-12-01T08:00:00Z", gpu: { name: "AMD Radeon", encoder: "AMD (AMF)" }, state: "offline" }],
    tasks: [{ id: "t", renderId: "r", outputId: "o", status: "failed", nodeId: "n", progress: 0, error: "x", createdAt: "2026-12-22T08:00:00Z", claimedAt: null, completedAt: null, bench: false, report: null, nodeName: "PC Studio", output: { id: "o", name: "Reels Card", contentId: "c" } }] };
  for (const width of [500, 375, 1280]) {
    const { page, errors, close } = await open("nodes", { width, props });
    for (const name of ["Cabut", "Download untuk Windows (x64)"]) { const box = (await page.getByRole("button", { name }).or(page.getByRole("link", { name })).first().boundingBox())!; expect([width, name, box.x >= 0 && box.x + box.width <= width]).toEqual([width, name, true]); }
    expect([width, await overflow(page), await page.getByText("Copyright").count(), errors]).toEqual([width, 0, 0, []]);
    await close();
  }
}, 90_000);

test("one bar for a list, one step bar for the wizards", async () => {
  const drafts = await open("drafts");
  const middle = async (locator: any) => { const box = (await locator.boundingBox())!; return Math.round(box.y + box.height / 2); };
  const parts = [drafts.page.getByRole("searchbox", { name: "Cari judul" }), drafts.page.getByRole("tablist", { name: "Status draft" }), drafts.page.getByRole("combobox", { name: "Sumber" })];
  const heights = await Promise.all(parts.map(middle)), lefts = await Promise.all(parts.map(async (part) => (await part.boundingBox())!.x));
  expect([Math.max(...heights) - Math.min(...heights) <= 1, lefts]).toEqual([true, [...lefts].sort((a, b) => a - b)]);
  await drafts.close();
  const steps = await open("steps", { width: 375, ready: "nav" });
  const sizes = await steps.page.getByRole("button").evaluateAll((all: HTMLElement[]) => all.map((button) => button.getBoundingClientRect().height));
  expect([sizes.length, Math.min(...sizes) >= 44]).toEqual([7, true]);
  await steps.page.getByText("Logo · langkah 2 dari 7").waitFor();
  await steps.page.getByTestId("step-Font").click();
  expect(await steps.page.evaluate(() => (window as any).step)).toBe(3);
  await steps.close();
}, 60_000);
