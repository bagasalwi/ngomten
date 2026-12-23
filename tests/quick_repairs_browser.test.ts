import { afterAll, beforeAll, expect, test } from "bun:test";
import { createRequire } from "node:module";
import { unlink, writeFile } from "node:fs/promises";
import { resolve } from "node:path";
import { viteAliases } from "./helpers/vite-aliases";
const { chromium } = createRequire(new URL("../apps/web/package.json", import.meta.url))("playwright");

/** Step 1 of the front-end audit (docs/audit-frontend-2026-12-23.md): the page frame and the small repairs. */
const PORT = 3159, NAME = "quick-repairs-validation";
const root = resolve("apps/web"), files: string[] = [];
const base = `http://127.0.0.1:${PORT}/${NAME}.html`;
let server: any, browser: any;

beforeAll(async () => {
  const write = async (ext: string, body: string) => { const file = resolve(root, `${NAME}.${ext}`); files.push(file); await writeFile(file, body); return file; };
  const where = `new URL("http://localhost" + (new URLSearchParams(location.search).get("path") || "/content"))`;
  const data = `{ user: { role: "admin" }, workspace: { id: "ws_uji", name: "Workspace uji", slug: "uji" }, workspaceRole: "admin", timeZone: "Asia/Jakarta", pushNotifications: true }`;
  const stores = await write("stores.ts", `import { writable } from "svelte/store"; export const navigating = writable(null); export const updated = { ...writable(false), check: async () => false }; export const page = writable({ data: ${data}, url: ${where}, params: {}, state: {} } as any);`);
  const state = await write("state.ts", `export const page = { data: ${data}, url: ${where}, params: {}, state: {} } as any; export const navigating = { from: null, to: null }; export const updated = { current: false, check: async () => false };`);
  const alias = { ...viteAliases(root), "$app/stores": stores, "$app/state": state };
  await write("vite.ts", `import { defineConfig } from "vite"; import { svelte } from "@sveltejs/vite-plugin-svelte"; import tailwindcss from "@tailwindcss/vite"; export default defineConfig({publicDir:"static",plugins:[tailwindcss(),svelte({configFile:false})],resolve:{alias:${JSON.stringify(alias)}},server:{host:"127.0.0.1",port:${PORT},strictPort:true}});`);
  await write("html", `<html><head><meta name="viewport" content="width=device-width,initial-scale=1"></head><body><div id="app"></div><script type="module" src="/${NAME}.ts"></script></body></html>`);
  // A tall page inside the real layout, with a title row and a save bar.
  await write("frame.svelte", `<script lang="ts">
    import Layout from './src/routes/+layout.svelte'; import PageHeader from './src/lib/components/PageHeader.svelte'; import { Button } from './src/lib/components/ui/button/index.js';
    let { data } = $props(); const query = new URLSearchParams(location.search);
  </script>
  <Layout {data}>
    <div data-slot="page" class="grid gap-6">
      <PageHeader title="Judul halaman" description={query.has('short') ? 'Pendek.' : 'Kalimat panjang yang menerangkan halaman ini dengan lengkap, cukup panjang untuk mendorong tombolnya turun ke bawah kalau dibiarkan, seperti dulu di halaman Template dan Profil caption.'}>
        {#snippet actions()}<Button variant="outline">Satu</Button><Button variant="outline">Dua tombol</Button><Button>Tombol utama</Button>{/snippet}
      </PageHeader>
      <div style="height:2400px">Isi</div>
      <div data-testid="save-bar" class="bg-background sticky bottom-(--bottom-nav) z-10 border p-3"><Button>Simpan</Button></div>
    </div>
  </Layout>`);
  await write("ts", `
    import { mount } from 'svelte';
    import Frame from './${NAME}.frame.svelte'; import Konten from './src/routes/content/+page.svelte'; import Sources from './src/routes/sources/+page.svelte'; import Drafts from './src/routes/source-drafts/+page.svelte';
    import Tokens from './src/routes/api-tokens/+page.svelte'; import Accounts from './src/routes/publishing/+page.svelte'; import SourceAsk from './src/lib/components/SourceAskCard.svelte'; import LogoSize from './src/routes/templates/logo/+page.svelte';
    import { Toaster } from './src/lib/components/ui/sonner/index.js'; import './src/app.css';
    const query = new URLSearchParams(location.search), views: any = { frame: Frame, konten: Konten, sources: Sources, drafts: Drafts, tokens: Tokens, accounts: Accounts, ask: SourceAsk, logo: LogoSize };
    if (query.has('dark')) document.documentElement.classList.add('dark');
    const view = query.get('view')!, props = JSON.parse(query.get('props') || '{}');
    mount(Toaster, { target: document.body }); mount(views[view], { target: document.getElementById('app')!, props: view === 'ask' ? props : { data: props } });
  `);
  server = Bun.spawn([process.execPath, "x", "vite", "--config", `${NAME}.vite.ts`], { cwd: root, stdout: "ignore", stderr: "ignore" });
  browser = await chromium.launch({ headless: true, ...(process.env.CHROME_PATH ? { executablePath: process.env.CHROME_PATH } : {}), args: ["--no-sandbox"] });
  for (let attempt = 0; attempt < 80; attempt++) { try { if ((await fetch(base)).ok) break; } catch {} await Bun.sleep(500); }
}, 60_000);
afterAll(async () => { await browser?.close(); server?.kill(); for (const file of files) await unlink(file).catch(() => {}); });

async function open(view: string, props: object, { width = 1440, height = 900, extra = "", context }: { width?: number; height?: number; extra?: string; context?: any } = {}) {
  const ctx = context ?? await browser.newContext({ viewport: { width, height } });
  const sent: Array<[string, string, any]> = [], errors: string[] = [];
  const page = await ctx.newPage();
  page.on("pageerror", (error: Error) => errors.push(error.message));
  await page.route("**/api/**", (route: any) => { const request = route.request(); let body = null; try { body = request.postDataJSON(); } catch { /* none */ } if (request.method() !== "GET") sent.push([request.method(), new URL(request.url()).pathname, body]); return route.fulfill({ json: body ?? {} }); });
  await page.goto(`${base}?view=${view}&props=${encodeURIComponent(JSON.stringify(props))}${extra}`);
  // Not the first element: the layout begins with the (hidden) toaster.
  await page.locator('#app :is(h1, [data-slot="card"])').first().waitFor({ timeout: 25_000 }).catch((error: Error) => { throw new Error(`${error.message}\n${errors.join("\n")}`); });
  return { page, sent, errors, ctx, close: () => ctx.close() };
}
const box = async (locator: any) => { const rect = await locator.boundingBox(); return { left: rect.x, right: rect.x + rect.width, top: rect.y, bottom: rect.y + rect.height, width: rect.width }; };
const session = (sidebar?: object) => ({ user: { id: "u", username: "budi", name: "Budi", role: "admin" }, workspace: { id: "ws_uji", name: "Workspace uji" }, workspaceRole: "admin", workspaces: [{ id: "ws_uji", name: "Workspace uji", role: "admin" }, { id: "ws_dua", name: "Workspace dua", role: "creator" }], isAppAdmin: true, sidebar });

test("the sidebar: folded on a tablet by itself, open on a computer, and as chosen from then on", async () => {
  const { page, ctx, errors, close } = await open("frame", session(), { width: 820, height: 1180 });
  const state = (want: string, why: string) => page.waitForFunction((value: string) => document.querySelector('[data-slot="sidebar"]')?.getAttribute("data-state") === value, want, { timeout: 8000 }).catch(() => { throw new Error(why); });
  const cookie = async () => (await ctx.cookies()).find((item: any) => item.name === "sidebar_state")?.value;
  await state("collapsed", "a tablet starts folded");
  expect(await cookie()).toBe("auto-false");
  expect((await box(page.locator("main"))).width).toBeGreaterThan(760);
  // Turned to landscape, or a wider window: open again, since nobody chose.
  await page.setViewportSize({ width: 1180, height: 820 });
  await state("expanded", "a wide window opens it");
  expect(await cookie()).toBe("auto-true");
  // A choice is kept at any width, and in the cookie the server reads.
  await page.getByRole("button", { name: "Ciutkan sidebar", exact: true }).click();
  await state("collapsed", "the button folds it");
  expect(await cookie()).toBe("false");
  await page.setViewportSize({ width: 1600, height: 900 });
  await page.waitForTimeout(300);
  await state("collapsed", "the choice stays when the window grows");
  // As the server hands it over: chosen open, on a tablet too.
  const kept = await open("frame", session({ open: true, chosen: true }), { width: 820, height: 1180 });
  await kept.page.waitForTimeout(600);
  expect(await kept.page.locator('[data-slot="sidebar"]').first().getAttribute("data-state")).toBe("expanded");
  expect(errors).toEqual([]);
  await kept.close(); await close();
}, 60_000);

test("phones: the workspace and the account on top, the rest in the bottom bar until the sidebar appears", async () => {
  const { page, close } = await open("frame", session(), { width: 390, height: 844 });
  const bar = page.getByTestId("phone-bar"), nav = page.getByRole("navigation", { name: "Mobile primary navigation" });
  expect(await bar.getByRole("button").count()).toBe(2);
  expect(await bar.getByRole("link").count()).toBe(1);
  // A save bar stays above the bottom bar, not behind it (measured before a menu locks the scroll).
  expect((await box(page.getByTestId("save-bar"))).bottom).toBeLessThanOrEqual((await box(nav)).top + 2);
  await page.getByTestId("phone-workspace").click();
  expect(await page.getByRole("menuitemradio").allInnerTexts()).toEqual(["Workspace uji\nAdmin", "Workspace dua\nCreator"]);
  await page.keyboard.press("Escape");
  await page.getByTestId("phone-account").click();
  expect((await page.getByRole("menuitem").allInnerTexts()).map((text: string) => text.trim())).toEqual(["Tema", "Akun", "Notifikasi", "Keluar"]);
  await page.keyboard.press("Escape");
  await page.waitForFunction(() => getComputedStyle(document.body).overflow !== "hidden");
  for (const [width, shown] of [[640, true], [767, true], [768, false]] as const) {
    await page.setViewportSize({ width, height: 844 });
    expect([width, await nav.isVisible(), await bar.isVisible()]).toEqual([width, shown, shown]);
  }
  expect((await box(page.getByTestId("save-bar"))).bottom).toBe(844);
  await close();
}, 60_000);

test("Tab first offers the way past the menu; the page buttons sit top right whatever the text says", async () => {
  const { page, close } = await open("frame", session());
  await page.keyboard.press("Tab");
  const skip = page.getByRole("link", { name: "Lewati ke isi" });
  expect(await skip.evaluate((link: HTMLElement) => document.activeElement === link)).toBe(true);
  expect((await box(skip)).width).toBeGreaterThan(80);
  await page.keyboard.press("Enter");
  expect(await page.evaluate(() => [document.activeElement?.tagName, location.hash])).toEqual(["MAIN", ""]);
  const place = async () => { const title = await box(page.getByRole("heading", { level: 1 })), main = await box(page.getByRole("button", { name: "Tombol utama" })), row = await box(page.locator("main header")); return { level: main.top < title.bottom, right: Math.abs(main.right - row.right) < 2 }; };
  expect(await place()).toEqual({ level: true, right: true });
  for (const width of [820, 768]) { await page.setViewportSize({ width, height: 1100 }); await page.waitForTimeout(350); expect([width, await place()]).toEqual([width, { level: true, right: true }]); }
  await page.setViewportSize({ width: 375, height: 700 });
  expect(await page.evaluate(() => document.documentElement.scrollWidth - innerWidth)).toBe(0);
  await close();
}, 60_000);

const row = (id: string, change: object = {}) => ({ id, title: id, displayTitle: `Judul konten ${id} yang cukup panjang untuk memenuhi satu baris penuh di daftar`, stage: "rendered", pipelineStage: "rendered", contentStatus: "generated", sourceType: "x", outputCount: 1, renderedCount: 1, createdAt: "2026-12-20T03:00:00Z", updatedAt: "2026-12-20T03:00:00Z", downloads: [], downloaded: null, publication: null, ...change });
const downloaded = { count: 1, at: "2026-12-20T05:00:00Z", by: null, channel: "web", label: "Di-download 20 Des", freshness: "edited", note: null };
const library = (contents: object[], change: object = {}) => ({ contents, counts: { all: contents.length, draft: 0, generated: 1, rendered: 1 }, total: contents.length, nextOffset: contents.length, hasMore: false, nextCursor: null, stage: "all", kind: "all", work: "all", sort: "newest", q: "", downloaded: "all", view: "table", trash: false, posted: "all", files: "all", archived: "hide", workspaceId: "ws_uji", date: null, dateBy: "created", today: "2026-12-23", trashDays: 30, canPurge: true,
  shortcuts: { createdToday: 0, renderedToday: 0, downloadedToday: 0, ready: 0, published: 0, archived: 0, purged: 1 }, ...change });

test("Konten: nothing overlaps beside the sidebar, and a content without files is not Siap render", async () => {
  const contents = [
    row("lama", { downloaded, downloads: [{ outputId: "o", name: "Reel", kind: "video", stale: true, files: 1, href: "/x" }] }),
    row("tanpa_file", { stage: "generated", pipelineStage: "caption_ready", renderedCount: 0, mediaPurgedAt: "2026-12-21T03:00:00Z" }),
    row("siap", { stage: "generated", pipelineStage: "caption_ready", renderedCount: 0 }),
  ];
  const { page, close } = await open("konten", library(contents));
  const line = (id: string) => page.getByRole("row").filter({ hasText: `Judul konten ${id}` });
  // Every width the list can have: a phone, beside an open and a folded sidebar, a computer.
  for (const width of [360, 564, 772, 924, 1000, 1184]) {
    await page.setViewportSize({ width, height: 900 });
    const clash = await page.evaluate(() => {
      const touch = (a: DOMRect, b: DOMRect) => a.left < b.right - 1 && b.left < a.right - 1 && a.top < b.bottom - 1 && b.top < a.bottom - 1;
      return [...document.querySelectorAll("tbody tr")].flatMap((tr) => {
        const seen = [...tr.querySelectorAll<HTMLElement>('[data-slot="badge"], [data-testid="download"], [data-testid="row-render"], [aria-haspopup="menu"], strong')].filter((element) => element.offsetParent).map((element) => [element.innerText || element.getAttribute("aria-label"), element.getBoundingClientRect()] as const);
        return seen.flatMap(([a, first], index) => seen.slice(index + 1).filter(([, second]) => touch(first, second)).map(([b]) => `${a} × ${b}`));
      });
    });
    expect([width, clash]).toEqual([width, []]);
    expect([width, await page.evaluate(() => document.documentElement.scrollWidth - innerWidth)]).toEqual([width, 0]);
  }
  const status = async (id: string) => (await line(id).getByTestId("row-status").innerText()).replace(/\s+/g, " ").trim();
  expect(await status("lama")).toBe("Dirender versi lama di-download");
  expect(await line("tanpa_file").getByText("Siap render").count()).toBe(0);
  expect(await status("tanpa_file")).toStartWith("File dihapus");
  expect(await line("tanpa_file").getByTestId("row-render").count()).toBe(0);
  expect(await line("siap").getByTestId("row-render").filter({ visible: true }).count()).toBe(1);
  // The keyboard gets past the filters in one step.
  await page.getByTestId("skip-daftar").focus();
  await page.keyboard.press("Enter");
  expect(await page.evaluate(() => document.activeElement?.id)).toBe("daftar");
  // The selection bar: words apart, and no red before the question.
  await line("lama").getByRole("checkbox").click();
  const actions = page.getByRole("toolbar", { name: "Aksi untuk konten terpilih" });
  expect(await actions.getByTestId("bulk-download").innerText()).toBe("Download");
  const colours = await actions.locator("a, button").evaluateAll((buttons: HTMLElement[]) => buttons.map((button) => getComputedStyle(button).color));
  expect([colours.length > 1, new Set(colours).size]).toEqual([true, 1]);
  await close();
}, 90_000);

test("one main button on an empty page", async () => {
  const empty = await open("konten", library([], { total: 0, counts: { all: 0, draft: 0, generated: 0, rendered: 0 } }));
  expect(await empty.page.getByRole("link", { name: /Buat konten/ }).allInnerTexts()).toEqual(["Buat konten"]);
  await empty.close();
  const tokens = await open("tokens", { tokens: [], apiBase: "https://contoh.id/api", scopes: [] });
  expect(await tokens.page.getByRole("button", { name: "Buat token" }).count()).toBe(1);
  await tokens.close();
  const sources = await open("sources", { monitors: [], kinds: [], workspaceTemplates: [], paused: false, weeklyReleases: null, weeklySetupError: "", setupError: "" });
  expect(await sources.page.getByRole("button", { name: /Tambah sumber/ }).allInnerTexts()).toEqual(["Tambah sumber"]);
  await sources.close();
}, 90_000);

test("Sumber otomatis off: no source claims to be active, and Draft sumber offers the switch", async () => {
  const monitor = (id: string, change: object = {}) => ({ id, label: `Sumber ${id}`, kind: "rss", target: "https://contoh.id/feed", isActive: true, intervalMinutes: 60, options: {}, nextCheckAt: null, lastCheckedAt: null, lastSeenAt: null, lastError: null, initializedAt: "2026-11-01T00:00:00Z", createdAt: "2026-11-01T00:00:00Z", counts: { created: 0, failed: 0, inbox: 0, lastCreatedAt: null }, ...change });
  const { page, close } = await open("sources", { monitors: [monitor("a"), monitor("b", { lastError: "Sumber menolak permintaan." }), monitor("c", { isActive: false })], kinds: [{ kind: "rss", enabled: true }], workspaceTemplates: [], paused: true, weeklyReleases: null, weeklySetupError: "", setupError: "" });
  await page.getByText("3 sumber · semuanya dijeda · 0 konten dibuat").waitFor();
  expect(await page.locator(".source-row").getByText("Dijeda", { exact: true }).count()).toBe(3);
  expect(await page.getByRole("button", { name: /^Cek .* sekarang$/ }).count()).toBe(0);
  await page.getByRole("switch", { name: "Sumber otomatis" }).click();
  await page.getByText("3 sumber · 2 aktif · 0 konten dibuat").waitFor();
  // Two of them: the one paused by hand has nothing to check until Lanjutkan (in its "⋯").
  expect(await page.getByRole("button", { name: /^Cek .* sekarang$/ }).count()).toBe(2);
  await close();

  const drafts = { drafts: [], total: 0, monitorId: "", monitors: [{ id: "a", label: "Sumber a", inbox: 0 }], canManageSources: true, paused: true, topics: [], templates: [] };
  const inbox = await open("drafts", drafts);
  const notice = inbox.page.getByTestId("drafts-paused");
  await notice.getByRole("button", { name: "Nyalakan" }).click();
  await notice.waitFor({ state: "detached" });
  expect(inbox.sent).toEqual([["PUT", "/api/source-monitors/pause", { paused: false }]]);
  await inbox.close();
  const creator = await open("drafts", { ...drafts, canManageSources: false });
  expect([await creator.page.getByTestId("drafts-paused").count(), await creator.page.getByRole("button", { name: "Nyalakan" }).count()]).toEqual([1, 0]);
  await creator.close();
}, 90_000);

test("Akun publikasi: the buttons of the cards share one line; Ukuran logo gives its text room", async () => {
  const account = (platform: string, change: object = {}) => ({ id: platform, platform, displayName: "Uji", username: "uji", proxyHint: null, status: "active", statusMessage: null, lastPublishedAt: null, lastUsedAt: null, credentialExpiresAt: null, metadata: { connection: "meta_token" }, ...change });
  const { page, close } = await open("accounts", { accounts: [account("instagram"), account("facebook"), account("tiktok", { metadata: {} })], enabled: true, tiktokEnabled: true, tiktokWindow: true, instagramWindow: true, held: {}, primaryActionAfterRender: "download", afterPublish: { deleteFilesSince: null, archiveSince: null, delayDays: 1 }, metaToken: true, metaQuota: { used: 3, limit: 100 } });
  const again = page.getByRole("button", { name: "Hubungkan ulang" });
  expect(await again.count()).toBe(3);
  expect(new Set(await again.evaluateAll((buttons: HTMLElement[]) => buttons.map((button) => Math.round(button.getBoundingClientRect().top)))).size).toBe(1);
  const colours = await page.getByRole("button", { name: "Putuskan" }).evaluateAll((buttons: HTMLElement[]) => buttons.map((button) => getComputedStyle(button).color));
  const muted = await page.evaluate(() => { const probe = document.createElement("i"); probe.className = "text-muted-foreground"; document.body.append(probe); return getComputedStyle(probe).color; });
  expect(new Set(colours)).toEqual(new Set([muted]));
  await close();

  const template = { id: "tmpl_uji", name: "Template uji", type: "carousel", isActive: true, logoScale: 1, defaultConfig: {}, config: {} };
  const logo = await open("logo", { templates: [template], own: { tmpl_uji: null }, size: 1, usage: {}, without: [], hasBuilderDesigns: false, kitWithSize: null }, { width: 564, height: 900 }).catch((error: Error) => ({ error }) as any);
  if (!logo.error) {
    const text = await box(logo.page.getByRole("status").first()), card = await box(logo.page.getByRole("region", { name: "Ukuran umum" }));
    expect(text.width).toBeGreaterThan(card.width * 0.8);
    await logo.page.setViewportSize({ width: 1184, height: 900 });
    expect((await box(logo.page.getByRole("status").first())).left).toBeGreaterThan(card.left + 400);
    await logo.close();
  } else throw logo.error;
}, 90_000);

test("a link that failed: one plain sentence, the server's words only on request, and a way on", async () => {
  const detail = `Failed to download media from https://video.contoh.id/${"a".repeat(180)}: 403 Forbidden`;
  const { page, close } = await open("ask", { contentId: "cnt_uji", reason: "Video atau foto dari X tidak bisa diambil. X menolak permintaan dari server.", detail }, { width: 375, height: 800 });
  await page.getByText("X menolak permintaan dari server.").waitFor();
  expect(await page.getByText("403 Forbidden").isVisible()).toBe(false);
  await page.getByText("Detail teknis").click();
  expect(await page.getByText("403 Forbidden").isVisible()).toBe(true);
  expect(await page.evaluate(() => document.documentElement.scrollWidth - innerWidth)).toBe(0);
  expect(await page.getByRole("button", { name: "Ambil lagi dari link" }).isEnabled()).toBe(true);
  await close();
}, 60_000);
