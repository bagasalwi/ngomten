import { expect, test } from "bun:test";
import { createRequire } from "node:module";
import { writeFile, unlink, mkdir } from "node:fs/promises";
import { resolve } from "node:path";
import { viteAliases } from "./helpers/vite-aliases";
const { chromium } = createRequire(new URL("../apps/web/package.json", import.meta.url))("playwright");

/**
 * The menu of each role, the settings pages as tabs of one page, the workspace switcher and the
 * /workspaces page, mounted with fixture data (the API is answered by the test).
 * Screenshots: /tmp/ngomten-workspaces-validation.
 */
test("the menu by role, settings as tabs, the workspace switcher and /workspaces", async () => {
  const root = resolve("apps/web"), prefix = "workspaces-validation", port = 3151;
  const files: string[] = [];
  const write = async (name: string, body: string) => { const file = resolve(root, `${prefix}.${name}`); files.push(file); await writeFile(file, body); };
  const mokultur = { id: "ws_mokultur", name: "Mokultur", slug: "mokultur" };
  const otaku = { id: "ws_otaku", name: "Seputarotaku", slug: "seputarotaku" };
  const personas: Record<string, any> = {
    creator: { user: { id: "u1", role: "editor", username: "kreator", name: "Kreator" }, workspace: mokultur, workspaceRole: "creator", isAppAdmin: false,
      workspaces: [{ ...mokultur, role: "creator" }, { ...otaku, role: "admin" }] },
    wsadmin: { user: { id: "u2", role: "editor", username: "redaktur", name: "Redaktur" }, workspace: otaku, workspaceRole: "admin", isAppAdmin: false,
      workspaces: [{ ...otaku, role: "admin" }] },
    appadmin: { user: { id: "u3", role: "admin", username: "admin", name: "Admin" }, workspace: mokultur, workspaceRole: "admin", isAppAdmin: true,
      workspaces: [{ ...mokultur, role: "admin" }, { ...otaku, role: "admin" }] },
  };
  const workspacesData = {
    workspaces: [
      { ...mokultur, members: [{ userId: "u3", name: "Admin", username: "admin", email: "a@x", appRole: "admin", role: "admin" }, { userId: "u1", name: "Kreator", username: "kreator", email: "k@x", appRole: "editor", role: "creator" }] },
      { ...otaku, members: [{ userId: "u2", name: "Redaktur", username: "redaktur", email: "r@x", appRole: "editor", role: "admin" }] },
    ],
    users: [{ id: "u1", name: "Kreator", username: "kreator", role: "editor" }, { id: "u2", name: "Redaktur", username: "redaktur", role: "editor" }, { id: "u3", name: "Admin", username: "admin", role: "admin" }],
  };
  const nav = resolve(root, `${prefix}.nav.ts`), stores = resolve(root, `${prefix}.stores.ts`), state = resolve(root, `${prefix}.state.ts`);
  await write("nav.ts", "export const invalidateAll = async () => {}; export const goto = async (url: string) => { (window as any).__goto = url; }; export const beforeNavigate = () => {}; export const afterNavigate = () => {}; export const replaceState = () => {};");
  // ?path= is the page the frame believes it is on.
  const where = 'new URL("http://localhost" + (new URLSearchParams(location.search).get("path") || "/dashboard"))';
  const pageData = '{ androidApp: true, workspace: { id: "ws_otaku", name: "Seputarotaku", slug: "seputarotaku" }, workspaceRole: "admin", user: { role: "admin" } }';
  await write("stores.ts", `import { writable } from "svelte/store"; export const navigating = writable(null); export const updated = { ...writable(false), check: async () => false }; export const page = writable({ data: ${pageData}, url: ${where}, params: {}, state: {} } as any);`);
  await write("state.ts", `export const page = { data: ${pageData}, url: ${where}, params: {}, state: {} } as any; export const navigating = { from: null, to: null }; export const updated = { current: false, check: async () => false };`);
  await write("svelte", `<script lang="ts">
    import Layout from './src/routes/+layout.svelte'; import Workspaces from './src/routes/workspaces/+page.svelte'; import LinkBio from './src/routes/link-bio/+page.svelte'; import Pilih from './src/routes/templates/pilih/+page.svelte';
    const params = new URLSearchParams(location.search);
    const personas = ${JSON.stringify(personas)};
    const data = { ...personas[params.get('as') || 'creator'], draftSources: params.has('sources') };
  </script>
  <Layout {data}>
    {#if params.get('page') === 'workspaces'}<Workspaces data={{ ...data, ...${JSON.stringify(workspacesData)} }} />
    {:else if params.get('page') === 'linkbio'}<LinkBio data={{ ...data, linkBio: { enabled: false, description: '', links: [], showPosts: true }, slug: 'uji', origin: 'https://contoh.id' }} />
    {:else if params.get('page') === 'pilih'}<Pilih data={{ ...data, templates: [], usage: {} }} />{:else}<p>Isi halaman</p>{/if}
  </Layout>`);
  await write("ts", `import { mount } from 'svelte'; import App from './${prefix}.svelte'; import './src/app.css'; mount(App, { target: document.getElementById('app')! });`);
  await write("html", `<html><head><meta name="viewport" content="width=device-width,initial-scale=1"></head><body><div id="app"></div><script type="module" src="/${prefix}.ts"></script></body></html>`);
  await write("vite.ts", `import {defineConfig} from 'vite'; import {svelte} from '@sveltejs/vite-plugin-svelte'; import tailwindcss from '@tailwindcss/vite'; export default defineConfig({publicDir:'static', plugins:[tailwindcss(),svelte({configFile:false})],resolve:{alias:${JSON.stringify({ ...viteAliases(root), "$app/navigation": nav, "$app/stores": stores, "$app/state": state })}},server:{host:'127.0.0.1',port:${port},strictPort:true}});`);
  const server = Bun.spawn([process.execPath, "x", "vite", "--config", `${prefix}.vite.ts`], { cwd: root, stdout: "ignore", stderr: "ignore" });
  const browser = await chromium.launch({ headless: true, ...(process.env.CHROME_PATH ? { executablePath: process.env.CHROME_PATH } : {}), args: ["--no-sandbox"] });
  const shots = "/tmp/ngomten-workspaces-validation";
  const errors: string[] = [];
  const calls: Array<{ method: string; path: string; body: any }> = [];
  try {
    for (let i = 0; i < 60; i++) { try { if ((await fetch(`http://127.0.0.1:${port}/${prefix}.html`)).ok) break; } catch {} await Bun.sleep(500); }
    await mkdir(shots, { recursive: true });
    const page = await browser.newPage({ viewport: { width: 1440, height: 900 } });
    page.on("pageerror", (error: Error) => errors.push(error.message));
    await page.route("**/api/**", async (route: any) => {
      const request = route.request();
      const url = new URL(request.url());
      calls.push({ method: request.method(), path: url.pathname, body: request.postDataJSON?.() ?? null });
      if (url.pathname === "/api/workspaces" && request.method() === "POST") return route.fulfill({ status: 201, json: { workspace: { id: "ws_new", name: "Media Baru", slug: "media-baru", members: [] } } });
      return route.fulfill({ json: { success: true, workspace: {}, member: {} } });
    });
    const open = async (query: string) => {
      await page.goto(`http://127.0.0.1:${port}/${prefix}.html?${query}`);
      // The shell is up (at phone width the sidebar menu itself only exists while its sheet is open).
      await page.locator('[data-slot="sidebar-wrapper"]').waitFor({ state: "attached", timeout: 15000 });
    };
    const navLabels = () => page.locator("#sidebar-menu").getByRole("link").allInnerTexts();
    const marked = () => page.locator("#sidebar-menu [aria-current]").allInnerTexts();
    const everyDay = ["Dashboard", "Konten", "Publikasi", "Aset"];

    // Creator: the four pages of every day, and Buat konten on top.
    await open("as=creator");
    expect(await navLabels()).toEqual(everyDay);
    expect(await page.getByRole("link", { name: "Buat konten" }).count()).toBe(1);
    const create = (await page.getByRole("link", { name: "Buat konten" }).boundingBox())!, first = (await page.locator("#sidebar-menu").getByRole("link").first().boundingBox())!;
    expect(create.y).toBeLessThan(first.y);
    // Draft sumber only while Sumber otomatis runs.
    await open("as=creator&sources&path=/source-drafts");
    expect([await navLabels(), await marked()]).toEqual([["Dashboard", "Konten", "Draft sumber", "Publikasi", "Aset"], ["Draft sumber"]]);
    await open("as=creator");
    await page.screenshot({ path: `${shots}/creator-nav.png` });

    // Switcher: shows the active workspace, lists both with the role, and switches through the API.
    const switcher = page.getByRole("button", { name: /Workspace: Mokultur/ });
    expect(await switcher.innerText()).toContain("Mokultur");
    await switcher.click();
    const items = page.getByRole("menuitemradio");
    expect(await items.allInnerTexts()).toEqual([expect.stringContaining("Mokultur"), expect.stringContaining("Seputarotaku")]);
    expect(await items.first().getAttribute("aria-checked")).toBe("true");
    expect(await items.nth(1).innerText()).toContain("Admin");
    await page.screenshot({ path: `${shots}/switcher-open.png` });
    const reload = page.waitForEvent("load");
    await items.nth(1).click();
    await reload;
    expect(calls.filter((call) => call.path === "/api/workspaces/active")).toEqual([{ method: "POST", path: "/api/workspaces/active", body: { workspaceId: "ws_otaku" } }]);

    // Workspace admin: also Template, Brand and one link to the settings; one workspace -> a static label.
    await open("as=wsadmin");
    expect(await navLabels()).toEqual([...everyDay, "Template", "Brand", "Pengaturan workspace"]);
    expect(await page.locator(".app-workspace-switcher__static").innerText()).toContain("Seputarotaku");

    // App Admin: eight links, all on the screen at 1280 × 720.
    await page.setViewportSize({ width: 1280, height: 720 });
    await open("as=appadmin");
    expect(await navLabels()).toEqual([...everyDay, "Template", "Brand", "Pengaturan workspace", "Admin aplikasi"]);
    expect(await page.locator("#sidebar-menu").evaluate((menu: HTMLElement) => menu.scrollHeight - menu.clientHeight)).toBeLessThanOrEqual(0);
    await page.screenshot({ path: `${shots}/appadmin-nav.png` });
    // Aplikasi Android moved to the account menu.
    await page.getByRole("button", { name: /^Akun @admin/ }).filter({ visible: true }).click();
    expect((await page.getByRole("menuitem").allInnerTexts()).map((text: string) => text.trim())).toEqual(["Tema", "Akun", "Aplikasi Android", "Pintasan keyboard", "Keluar"]);
    await page.keyboard.press("Escape");

    // A settings page: one title, a tab for each page, the area marked in the menu, its own name not said twice.
    await page.setViewportSize({ width: 1440, height: 900 });
    await open("as=appadmin&page=linkbio&path=/link-bio");
    const tabs = page.getByRole("navigation", { name: "Pengaturan workspace" });
    expect(await tabs.getByRole("link").evaluateAll((links: HTMLAnchorElement[]) => links.map((link) => link.innerText.trim()))).toEqual(["Akun publikasi", "Profil caption", "Sumber otomatis", "Link in bio", "Ukuran logo", "Anggota", "Token API"]);
    expect(await tabs.locator('[aria-current="page"]').innerText()).toBe("Link in bio");
    expect(await marked()).toEqual(["Pengaturan workspace"]);
    expect(await page.getByRole("heading", { level: 1 }).allInnerTexts()).toEqual(["Pengaturan workspace"]);
    expect((await page.getByRole("heading", { level: 2, name: "Link in bio" }).boundingBox())!.width).toBeLessThanOrEqual(1);
    // A long form saves with the one floating bar, which is there only once something changed.
    expect(await page.getByTestId("save-bar").count()).toBe(0);
    await page.getByLabel("Deskripsi").fill("Kabar film dan musik");
    const bar = page.getByRole("region", { name: "Simpan link in bio" });
    await bar.getByRole("button", { name: "Simpan" }).waitFor();
    const place = (await bar.boundingBox())!;
    // Under the form when it is short, at the bottom of the screen when it is long: in view either way.
    expect([place.y > 600, place.y + place.height <= 900]).toEqual([true, true]);
    await bar.getByRole("button", { name: "Batalkan" }).click();
    await bar.waitFor({ state: "detached" });
    // Where the tabs do not fit they are one button with the same list.
    for (const [width, height] of [[820, 1180], [390, 844]] as const) {
      await page.setViewportSize({ width, height });
      await open("as=appadmin&page=linkbio&path=/link-bio");
      expect([width, await tabs.isVisible()]).toEqual([width, false]);
      await page.getByTestId("area-switch").click();
      expect((await page.getByRole("menuitem").allInnerTexts()).map((text: string) => text.trim())).toHaveLength(7);
      expect(await page.getByRole("menuitem", { name: "Anggota" }).getAttribute("href")).toBe("/members");
      await page.keyboard.press("Escape");
      expect([width, await page.evaluate(() => document.documentElement.scrollWidth - innerWidth)]).toEqual([width, 0]);
    }
    await page.setViewportSize({ width: 1440, height: 900 });
    // A page inside another one says so above its title.
    await open("as=appadmin&page=pilih&path=/templates/pilih");
    const back = page.getByTestId("back-link");
    expect([await back.innerText(), await back.getAttribute("href"), await marked()]).toEqual(["Template", "/templates", ["Template"]]);
    expect((await back.boundingBox())!.y).toBeLessThan((await page.getByRole("heading", { level: 1, name: "Pilih template" }).boundingBox())!.y);

    // /workspaces: members per workspace, add a member, change a role, create a workspace.
    calls.length = 0;
    await open("as=appadmin&page=workspaces&path=/workspaces");
    await page.getByRole("heading", { name: "Admin aplikasi", level: 1 }).waitFor();
    const otakuCard = page.locator('[data-workspace="seputarotaku"]');
    expect(await otakuCard.getByText("Redaktur").count()).toBeGreaterThan(0);
    await otakuCard.getByLabel("Tambah akun").selectOption("u1");
    await otakuCard.getByLabel("Peran", { exact: true }).selectOption("creator");
    await otakuCard.getByRole("button", { name: "Tambah" }).click();
    await page.getByText(/ditambahkan ke Seputarotaku/).waitFor();
    expect(calls.at(-1)).toEqual({ method: "POST", path: "/api/workspaces/ws_otaku/members", body: { userId: "u1", role: "creator" } });
    await page.locator('[data-workspace="mokultur"]').getByLabel("Peran Kreator").selectOption("admin");
    await page.waitForTimeout(200);
    expect(calls.at(-1)).toEqual({ method: "PATCH", path: "/api/workspaces/ws_mokultur/members/u1", body: { role: "admin" } });
    await page.getByRole("button", { name: "Buat workspace" }).first().click();
    await page.getByLabel("Nama media").fill("Media Baru");
    await page.screenshot({ path: `${shots}/workspaces-create.png` });
    await page.getByRole("dialog").getByRole("button", { name: "Buat workspace" }).click();
    await page.waitForTimeout(200);
    expect(calls.at(-1)).toEqual({ method: "POST", path: "/api/workspaces", body: { name: "Media Baru" } });
    await page.screenshot({ path: `${shots}/workspaces-page.png`, fullPage: true });

    // Phone width: no horizontal scroll, 44px controls in the add-member row.
    await page.setViewportSize({ width: 375, height: 812 });
    await open("as=appadmin&page=workspaces&path=/workspaces");
    await page.getByRole("heading", { name: "Admin aplikasi", level: 1 }).waitFor();
    expect(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth)).toBe(true);
    const addButton = await page.locator('[data-workspace="mokultur"]').getByRole("button", { name: "Tambah" }).boundingBox();
    expect(addButton!.height).toBeGreaterThanOrEqual(43.5);
    await page.screenshot({ path: `${shots}/workspaces-375.png`, fullPage: true });

    expect(errors).toEqual([]);
  } finally {
    await browser.close();
    server.kill();
    await Promise.all(files.map((file) => unlink(file)));
  }
}, 120000);
