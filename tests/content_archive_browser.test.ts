import { expect, test } from "bun:test";
import { createRequire } from "node:module";
import { mkdir, unlink, writeFile } from "node:fs/promises";
import { resolve } from "node:path";
import { viteAliases } from "./helpers/vite-aliases";
const { chromium } = createRequire(new URL("../apps/web/package.json", import.meta.url))("playwright");

/** Setelah tayang on Akun publikasi, and Sudah dipublikasikan / Arsip on Konten. */
const PORT = 3157, NAME = "content-archive-validation";

test("Setelah tayang is switched on with care, and Konten filters what went live and Arsip", async () => {
  const root = resolve("apps/web");
  const files: string[] = [];
  const write = async (ext: string, body: string) => { const file = resolve(root, `${NAME}.${ext}`); files.push(file); await writeFile(file, body); return file; };
  const nav = await write("nav.ts", "export const invalidateAll = async () => { (window as any).reloads = ((window as any).reloads || 0) + 1; }; export const goto = async (to: string) => { (window as any).went = to; }; export const beforeNavigate = () => {}; export const afterNavigate = () => {}; export const replaceState = () => {}; export const pushState = () => {};");
  const stores = await write("stores.ts", 'import { writable } from "svelte/store"; export const navigating = writable(null); export const updated = { check: async () => false }; export const page = writable({ data: { workspace: { id: "ws_uji", name: "Workspace uji", slug: "uji" }, timeZone: "Asia/Jakarta" }, url: new URL("http://localhost/content"), state: {} });');
  await write("vite.ts", `import { defineConfig } from "vite"; import { svelte } from "@sveltejs/vite-plugin-svelte"; import tailwindcss from "@tailwindcss/vite"; export default defineConfig({publicDir:"static",plugins:[tailwindcss(),svelte({configFile:false})],resolve:{alias:{...${JSON.stringify(viteAliases(root))},"$app/navigation":${JSON.stringify(nav)},"$app/stores":${JSON.stringify(stores)}}},server:{host:"127.0.0.1",port:${PORT},strictPort:true}});`);
  const row = (id: string, title: string, change: object = {}) => ({ id, title, displayTitle: title, stage: "rendered", pipelineStage: "rendered", contentStatus: "generated", sourceType: "x", sourceUrl: "https://x.com/a/status/1", outputCount: 1, renderedCount: 1, createdAt: "2026-12-20T03:00:00Z", updatedAt: "2026-12-20T03:00:00Z", thumbAssetId: null, downloads: [], publication: null, downloaded: null, mediaPurgedAt: null, archivedAt: null, isProcessing: false, ...change });
  const contents = [row("c_kerja", "Masih dikerjakan"), row("c_arsip", "Sudah tayang dan diarsipkan", { archivedAt: "2026-12-22T03:00:00Z", mediaPurgedAt: "2026-12-22T03:00:00Z" })];
  const list = { contents, counts: { all: 2, draft: 0, generated: 0, rendered: 2 }, total: 2, nextOffset: 2, hasMore: false, nextCursor: null, stage: "all", kind: "all", sort: "newest", q: "", downloaded: "all", view: "table", trash: false, posted: "all", files: "all", archived: "hide", workspaceId: "ws_uji", date: null, dateBy: "created", work: "all",
    shortcuts: { createdToday: 0, renderedToday: 0, downloadedToday: 0, ready: 1, published: 21, archived: 3, purged: 0 }, today: "2026-12-23", trashDays: 30, canPurge: true };
  await write("svelte", `<script lang="ts">import Konten from './src/routes/content/+page.svelte'; import Card from './src/lib/components/publish/AfterPublishCard.svelte'; import ConfirmHost from './src/lib/components/ConfirmHost.svelte'; import { Toaster } from './src/lib/components/ui/sonner/index.js';
    const params = new URLSearchParams(location.search); const list = { ...${JSON.stringify(list)}, ...JSON.parse(params.get('data') || '{}') } as any;</script><Toaster /><ConfirmHost />{#if params.has('card')}<Card value={{ deleteFilesSince: null, archiveSince: null, delayDays: 1 }} />{:else}<Konten data={list} />{/if}`);
  await write("ts", `import { mount } from 'svelte'; import App from './${NAME}.svelte'; import './src/app.css'; if (new URLSearchParams(location.search).has('dark')) document.documentElement.classList.add('dark'); mount(App, { target: document.getElementById('app')! });`);
  await write("html", `<html><head><meta name="viewport" content="width=device-width,initial-scale=1"></head><body class="bg-canvas p-4"><div id="app"></div><script type="module" src="/${NAME}.ts"></script></body></html>`);
  const server = Bun.spawn([process.execPath, "x", "vite", "--config", `${NAME}.vite.ts`], { cwd: root, stdout: "ignore", stderr: "ignore" });
  const browser = await chromium.launch({ headless: true, ...(process.env.CHROME_PATH ? { executablePath: process.env.CHROME_PATH } : {}), args: ["--no-sandbox"] });
  const shots = process.env.ARCHIVE_SHOTS;
  if (shots) await mkdir(shots, { recursive: true });
  try {
    const base = `http://127.0.0.1:${PORT}/${NAME}.html`;
    for (let attempt = 0; attempt < 80; attempt++) { try { if ((await fetch(base)).ok) break; } catch {} await Bun.sleep(500); }
    const errors: string[] = [], sent: any[] = [];
    const page = await browser.newPage({ viewport: { width: 1360, height: 900 } });
    page.on("pageerror", (error: Error) => errors.push(error.message));
    const setting = { deleteFilesSince: null as string | null, archiveSince: null as string | null, delayDays: 1 };
    let refuse = false;
    await page.route("**/api/**", (route: any) => {
      const path = new URL(route.request().url()).pathname, body = route.request().method() === "GET" ? null : route.request().postDataJSON();
      if (body) sent.push([route.request().method(), path, body]);
      if (refuse) return route.fulfill({ status: 400, json: { message: "Belum bisa disimpan sekarang." } });
      if (path === "/api/workspace-prefs") {
        const change = body.afterPublish;
        if (change.deleteFiles !== undefined) setting.deleteFilesSince = change.deleteFiles ? "2026-12-23T05:00:00Z" : null;
        if (change.archive !== undefined) setting.archiveSince = change.archive ? "2026-12-23T05:00:00Z" : null;
        if (change.delayDays !== undefined) setting.delayDays = change.delayDays;
        return route.fulfill({ json: { prefs: { afterPublish: setting } } });
      }
      return route.fulfill({ json: path === "/api/content/archive" ? { ids: body.ids, more: false } : {} });
    });

    // --- Setelah tayang
    await page.goto(`${base}?card`);
    const card = page.getByTestId("after-publish"), filesSwitch = page.getByRole("switch", { name: "Hapus hasil render dan video sumber" }), archiveSwitch = page.getByRole("switch", { name: "Pindahkan ke Arsip" });
    await card.waitFor({ timeout: 40_000 }).catch((error: Error) => { throw new Error(`${error.message}\n${errors.join("\n")}`); });
    expect([await filesSwitch.isChecked(), await archiveSwitch.isChecked()]).toEqual([false, false]);
    expect(await page.getByRole("radio", { name: "1 hari" }).isDisabled()).toBe(true);
    // Deleting asks first; saying no leaves it off and sends nothing.
    await filesSwitch.click();
    await page.getByText("tidak bisa dikembalikan").waitFor();
    await page.getByRole("button", { name: "Batal" }).click();
    await page.waitForTimeout(200);
    expect([await filesSwitch.isChecked(), sent.length]).toEqual([false, 0]);
    await filesSwitch.click();
    await page.getByRole("button", { name: "Nyalakan" }).click();
    await page.getByText("File akan dihapus otomatis setelah tayang.").waitFor();
    expect(await filesSwitch.isChecked()).toBe(true);
    await archiveSwitch.click();
    await page.getByText("Konten akan masuk Arsip setelah tayang.").waitFor();
    await page.getByRole("radio", { name: "3 hari" }).click();
    await card.getByText("3 hari setelah post terakhirnya tayang").waitFor();
    expect(sent).toEqual([{ deleteFiles: true }, { archive: true }, { delayDays: 3 }].map((afterPublish) => ["PATCH", "/api/workspace-prefs", { afterPublish }]));
    if (shots) await page.screenshot({ path: resolve(shots, "kartu.png") });
    refuse = true;
    await archiveSwitch.click();
    await page.getByText("Belum bisa disimpan sekarang.").waitFor();
    expect(await archiveSwitch.isChecked()).toBe(true);
    refuse = false;

    // --- Konten
    const open = (data: object = {}, extra = "") => page.goto(`${base}?data=${encodeURIComponent(JSON.stringify(data))}${extra}`);
    const went = () => page.evaluate(() => (window as any).went);
    await open();
    const shortcut = page.getByTestId("shortcut-posted");
    await shortcut.waitFor();
    expect([(await shortcut.innerText()).replace(/\s+/g, " "), await shortcut.getAttribute("href")]).toEqual(["Sudah dipublikasikan 21", "/content?posted=yes"]);
    expect(await page.getByTestId("shortcut-archived").getAttribute("href")).toBe("/content?archived=only");
    if (shots) await page.screenshot({ path: resolve(shots, "konten.png") });
    await page.getByTestId("filter-posted").click();
    await page.getByTestId("filter-posted-yes").waitFor();
    if (shots) await page.screenshot({ path: resolve(shots, "menu.png") });
    await page.getByTestId("filter-posted-yes").click();
    expect(await went()).toBe("/content?posted=yes");
    // The menu stays open for a second choice (Arsip is in it too).
    if (!(await page.getByTestId("filter-archived-only").isVisible())) await page.getByTestId("filter-posted").click();
    await page.getByTestId("filter-archived-only").click();
    expect(await went()).toBe("/content?archived=only");
    await page.keyboard.press("Escape");
    await page.getByTestId("filter-archived-only").waitFor({ state: "hidden" });
    // Archived rows are badged; the menus offer the way in and out.
    expect(await page.getByTestId("archived-badge").filter({ visible: true }).count()).toBeGreaterThan(0);
    sent.length = 0;
    await page.getByRole("button", { name: "Opsi Masih dikerjakan" }).filter({ visible: true }).first().click();
    await page.getByTestId("archive").click();
    await page.getByText("Konten dipindahkan ke Arsip.").waitFor();
    await page.getByRole("button", { name: "Urungkan" }).click();
    await page.getByText("Konten dikeluarkan dari Arsip.").waitFor();
    expect(sent).toEqual([["POST", "/api/content/archive", { ids: ["c_kerja"], archived: true }], ["POST", "/api/content/archive", { ids: ["c_kerja"], archived: false }]]);
    await page.getByRole("button", { name: "Opsi Sudah tayang dan diarsipkan" }).filter({ visible: true }).first().click();
    expect([await page.getByTestId("unarchive").count(), await page.getByTestId("archive").count()]).toEqual([1, 0]);
    await page.keyboard.press("Escape");

    // The filter that is set: on the button, on its shortcut (a second tap clears it), and an empty Arsip says how to use it.
    await open({ posted: "yes" });
    await shortcut.waitFor();
    expect([await page.getByTestId("filter-posted").innerText(), await shortcut.getAttribute("aria-current"), await shortcut.getAttribute("href")]).toEqual(["Sudah dipublikasikan", "true", "/content"]);
    await open({ archived: "only", contents: [], total: 0, counts: { all: 0, draft: 0, generated: 0, rendered: 0 } });
    await page.getByText("Arsip kosong").waitFor();
    for (const extra of ["", "&dark"]) {
      await page.setViewportSize({ width: 390, height: 844 });
      await open({ posted: "yes" }, extra);
      await shortcut.waitFor();
      await page.waitForTimeout(300);
      expect(await page.evaluate(() => document.documentElement.scrollWidth - document.documentElement.clientWidth)).toBe(0);
      if (shots) await page.screenshot({ path: resolve(shots, `hp${extra ? "-gelap" : ""}.png`) });
      await page.goto(`${base}?card${extra}`);
      await card.waitFor();
      expect(await page.evaluate(() => document.documentElement.scrollWidth - document.documentElement.clientWidth)).toBe(0);
      if (shots) await page.screenshot({ path: resolve(shots, `hp-kartu${extra ? "-gelap" : ""}.png`) });
    }
    expect(errors).toEqual([]);
  } finally {
    await browser.close();
    server.kill();
    for (const file of files) await unlink(file).catch(() => {});
  }
}, 100_000);
