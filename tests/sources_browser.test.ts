import { expect, test } from "bun:test";
import { createRequire } from "node:module";
import { mkdir, unlink, writeFile } from "node:fs/promises";
import { resolve } from "node:path";
import { viteAliases } from "./helpers/vite-aliases";
const { chromium } = createRequire(new URL("../apps/web/package.json", import.meta.url))("playwright");

// Renders /sources inside the real layout with mocked API data. Set SOURCES_SCREENSHOT_DIR to keep screenshots.
test("Sumber otomatis lists monitors and drives add, check, pause and delete", async () => {
  const root = resolve("apps/web"), prefix = "sources-validation", port = 3014;
  const files: string[] = [];
  const write = async (name: string, body: string) => { const file = resolve(root, `${prefix}.${name}`); files.push(file); await writeFile(file, body); };
  const minutesAgo = (minutes: number) => new Date(Date.now() - minutes * 60_000).toISOString();
  const monitors: any[] = [
    { id: "srcmon_yt", label: "Nintendo of America", kind: "youtube", target: "@NintendoAmerica", isActive: true, intervalMinutes: 60, options: { maxPerRun: 3, channelId: "UCGIY_O-8vW4rfX98KlMkvRg", autoContent: true }, nextCheckAt: minutesAgo(-40), lastCheckedAt: minutesAgo(20), lastSeenAt: minutesAgo(300), lastError: null, initializedAt: minutesAgo(2000), createdAt: minutesAgo(3000), counts: { created: 7, failed: 0, lastCreatedAt: minutesAgo(180) } },
    { id: "srcmon_bbc", label: "BBC News", kind: "rss", target: "https://feeds.bbci.co.uk/news/world/rss.xml", isActive: true, intervalMinutes: 30, options: { maxPerRun: 2 }, nextCheckAt: minutesAgo(-10), lastCheckedAt: minutesAgo(20), lastSeenAt: minutesAgo(25), lastError: "Sumber menolak permintaan dari server (403). Coba lagi nanti.", initializedAt: minutesAgo(900), createdAt: minutesAgo(1000), counts: { created: 12, failed: 1, lastCreatedAt: minutesAgo(60) } },
    { id: "srcmon_x", label: "@NintendoAmerica", kind: "x", target: "NintendoAmerica", isActive: false, intervalMinutes: 120, options: { maxPerRun: 3 }, nextCheckAt: null, lastCheckedAt: minutesAgo(1500), lastSeenAt: null, lastError: null, initializedAt: minutesAgo(1600), createdAt: minutesAgo(1700), counts: { created: 0, failed: 0, lastCreatedAt: null } },
  ];
  const kinds = [
    { kind: "youtube", enabled: true }, { kind: "rss", enabled: true },
    { kind: "x", enabled: true, beta: true, note: "Lewat layanan publik FxTwitter (tanpa API berbayar). Bisa gagal sementara jika layanan itu dibatasi." },
    { kind: "tiktok", enabled: false, note: "Segera. Butuh yt-dlp versi 2025 ke atas di server; versi terpasang belum bisa membaca profil TikTok." },
  ];
  await write("nav.ts", "export const invalidateAll = async () => {}; export const goto = async (url: string) => { (window as any).__goto = url; };");
  await write("stores.ts", 'import { writable } from "svelte/store"; export const navigating = writable(null); export const page = writable({data:{user:{role:"editor"}},url:new URL("http://localhost/sources")});');
  await write("svelte", `<script lang="ts">
    import Layout from './src/routes/+layout.svelte'; import Sources from './src/routes/sources/+page.svelte';
    const empty = new URLSearchParams(location.search).get('mode') === 'empty';
    const data = { monitors: empty ? [] : ${JSON.stringify(monitors)}, kinds: ${JSON.stringify(kinds)}, setupError: "" };
  </script>
  <Layout data={{user:{role:"editor",username:"editor"},workspace:{id:"ws_mokultur",name:"Mokultur",slug:"mokultur"},workspaceRole:"admin",workspaces:[{id:"ws_mokultur",name:"Mokultur",slug:"mokultur",role:"admin"}]}}><Sources {data} /></Layout>`);
  await write("ts", `import { mount } from 'svelte'; import App from './${prefix}.svelte'; import './src/app.css'; mount(App, {target:document.getElementById('app')!});`);
  await write("html", `<html><head><meta name="viewport" content="width=device-width,initial-scale=1"></head><body><div id="app"></div><script type="module" src="/${prefix}.ts"></script></body></html>`);
  await write("vite.ts", `import {defineConfig} from 'vite'; import {svelte} from '@sveltejs/vite-plugin-svelte'; import tailwindcss from '@tailwindcss/vite'; export default defineConfig({publicDir:'static', plugins:[tailwindcss(),svelte({configFile:false})],resolve:{alias:{...${JSON.stringify(viteAliases(root))},'$app/navigation':${JSON.stringify(resolve(root, `${prefix}.nav.ts`))},'$app/stores':${JSON.stringify(resolve(root, `${prefix}.stores.ts`))}}},server:{host:'127.0.0.1',port:${port},strictPort:true}});`);
  const server = Bun.spawn([process.execPath, "x", "vite", "--config", `${prefix}.vite.ts`], { cwd: root, stdout: "ignore", stderr: "ignore" });
  const browser = await chromium.launch({ headless: true, ...(process.env.CHROME_PATH ? { executablePath: process.env.CHROME_PATH } : {}), args: ["--no-sandbox"] });
  const shots = process.env.SOURCES_SCREENSHOT_DIR;
  if (shots) await mkdir(shots, { recursive: true });
  const errors: string[] = [];
  const requests: Array<{ method: string; path: string; body: any }> = [];
  try {
    for (let i = 0; i < 60; i++) { try { if ((await fetch(`http://localhost:${port}/${prefix}.html`)).ok) break; } catch {} await Bun.sleep(500); }
    const page = await browser.newPage({ viewport: { width: 1440, height: 1000 } });
    page.setDefaultTimeout(8000);
    page.on("pageerror", (error: Error) => errors.push(error.message));
    await page.route("**/api/source-monitors**", async (route: any) => {
      const req = route.request(), url = new URL(req.url());
      const body = req.postData() ? req.postDataJSON() : null;
      requests.push({ method: req.method(), path: url.pathname, body });
      if (req.method() === "POST" && url.pathname === "/api/source-monitors") {
        const created = { id: "srcmon_new", label: "Mokultur", kind: body.kind, target: "@mokultur", isActive: true, intervalMinutes: body.intervalMinutes, options: body.options, nextCheckAt: new Date().toISOString(), lastCheckedAt: null, lastSeenAt: null, lastError: null, initializedAt: null, createdAt: new Date().toISOString(), counts: { created: 0, failed: 0, lastCreatedAt: null } };
        monitors.push(created);
        return route.fulfill({ status: 201, json: { monitor: created, preview: { itemCount: 15, feedTitle: "Mokultur" } } });
      }
      if (req.method() === "PATCH") {
        const monitor = monitors.find((entry) => url.pathname.endsWith(entry.id));
        Object.assign(monitor, body);
        return route.fulfill({ json: { monitor } });
      }
      if (req.method() === "DELETE") return route.fulfill({ json: { success: true } });
      if (url.pathname.endsWith("/check")) return route.fulfill({ status: 202, json: { success: true } });
      return route.fulfill({ json: { monitors, kinds } });
    });
    await page.goto(`http://localhost:${port}/${prefix}.html`, { timeout: 30_000 });
    await page.getByRole("heading", { name: "Sumber otomatis" }).waitFor({ timeout: 30_000 });

    // A tab of Pengaturan workspace, which the menu marks.
    expect(await page.getByRole("navigation", { name: "Pengaturan workspace" }).locator('a[href="/sources"]').getAttribute("aria-current")).toBe("page");
    expect(await page.locator("#sidebar-menu [aria-current]").allInnerTexts()).toEqual(["Pengaturan workspace"]);
    // Rows show status, last error and counts.
    await page.getByText("Perlu dicek", { exact: true }).waitFor();
    expect(await page.locator(".source-row").count()).toBe(3);
    expect(await page.getByText("Dijeda", { exact: true }).count()).toBe(1);
    await page.getByText("Sumber menolak permintaan dari server (403). Coba lagi nanti.").waitFor();
    await page.getByText(/7 konten dibuat/).waitFor();
    if (shots) await page.screenshot({ path: `${shots}/sources-1440.png`, fullPage: true });

    // Add dialog: TikTok is disabled with an explanation; YouTube with "ambil 3 terbaru".
    await page.getByRole("button", { name: "Tambah sumber", exact: true }).click();
    const dialog = page.getByRole("dialog");
    expect(await dialog.getByRole("button", { name: /TikTok/ }).isDisabled()).toBe(true);
    await dialog.getByRole("button", { name: /YouTube/ }).click();
    await dialog.getByLabel("Channel YouTube").fill("@mokultur");
    await dialog.getByLabel("Hanya Shorts").check();
    await dialog.getByLabel("Ambil 3 terbaru sekarang").check();
    await dialog.getByLabel("Cek setiap", { exact: true }).selectOption("30");
    await page.waitForTimeout(400); // let the dialog fade-in finish before capturing
    // The dialog surface must be opaque.
    expect(await dialog.evaluate((node: HTMLElement) => getComputedStyle(node).backgroundColor)).not.toBe("rgba(0, 0, 0, 0)");
    if (shots) await page.screenshot({ path: `${shots}/sources-dialog-1440.png` });
    await dialog.getByRole("button", { name: "Tambah sumber", exact: true }).click();
    await page.getByText(/Mokultur dipantau\. 15 post terbaca/).waitFor();
    const create = requests.find((entry) => entry.method === "POST" && entry.path === "/api/source-monitors");
    expect(create?.body).toEqual({ kind: "youtube", target: "@mokultur", label: "", intervalMinutes: 30, options: { maxPerRun: 3, context: "", keywords: "", autoContent: false, outputs: [], shortsOnly: true, includeReplies: false, backfill: true } });

    // Cek sekarang, pause and delete.
    await page.locator(".source-row").first().getByRole("button", { name: "Cek Nintendo of America sekarang" }).click();
    await page.getByText(/Pengecekan Nintendo of America dijadwalkan/).waitFor();
    expect(requests.some((entry) => entry.path === "/api/source-monitors/srcmon_yt/check" && entry.method === "POST")).toBe(true);
    // One button and one menu a row: Jeda, Ubah and Hapus are in "⋯".
    expect(await page.locator(".source-row").first().getByRole("button").count()).toBe(2);
    await page.getByRole("button", { name: "Opsi Nintendo of America" }).click();
    expect(await page.getByRole("menuitem").allInnerTexts()).toEqual(["Jeda", "Ubah", "Hapus"]);
    await page.getByRole("menuitem", { name: "Jeda" }).click();
    await page.getByText("Nintendo of America dijeda.").waitFor();
    expect(requests.find((entry) => entry.method === "PATCH")?.body).toEqual({ isActive: false });
    await page.getByRole("button", { name: "Opsi BBC News" }).click();
    await page.getByRole("menuitem", { name: "Hapus" }).click();
    await page.getByRole("heading", { name: "Hapus BBC News?" }).waitFor();
    await page.getByRole("button", { name: "Hapus sumber" }).click();
    await page.getByText(/BBC News dihapus/).waitFor();
    expect(requests.some((entry) => entry.method === "DELETE" && entry.path === "/api/source-monitors/srcmon_bbc")).toBe(true);

    // Phones: no horizontal scroll and 44px touch targets for row actions.
    await page.setViewportSize({ width: 375, height: 812 });
    await page.goto(`http://localhost:${port}/${prefix}.html`);
    await page.getByRole("heading", { name: "Sumber otomatis" }).waitFor();
    expect(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth)).toBe(true);
    const heights = await page.locator(".source-row button").evaluateAll((buttons: HTMLElement[]) => buttons.map((button) => button.getBoundingClientRect().height));
    expect(Math.min(...heights)).toBeGreaterThanOrEqual(44);
    if (shots) await page.screenshot({ path: `${shots}/sources-375.png`, fullPage: true });
    await page.evaluate(() => document.documentElement.classList.add("dark"));
    if (shots) await page.screenshot({ path: `${shots}/sources-375-dark.png`, fullPage: true });
    await page.goto(`http://localhost:${port}/${prefix}.html?mode=empty`);
    await page.getByText("Belum ada sumber yang dipantau.").waitFor();
    if (shots) await page.screenshot({ path: `${shots}/sources-empty-375.png`, fullPage: true });
    expect(errors).toEqual([]);
  } finally { await browser.close(); server.kill(); await Promise.all(files.map((file) => unlink(file))); }
}, 120000);
