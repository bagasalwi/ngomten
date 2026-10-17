import { expect, test } from "bun:test";
import { createRequire } from "node:module";
import { writeFile, unlink, mkdir } from "node:fs/promises";
import { resolve } from "node:path";
const { chromium } = createRequire(new URL("../apps/web/package.json", import.meta.url))("playwright");

/**
 * The workspace switcher, the role-based navigation and the /workspaces page, mounted with
 * fixture data (the API is answered by the test). Screenshots: /tmp/mokusocial-workspaces-validation.
 */
test("workspace switcher, role-based nav and the /workspaces page", async () => {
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
  await write("nav.ts", "export const invalidateAll = async () => {}; export const goto = async (url: string) => { (window as any).__goto = url; };");
  await write("stores.ts", 'import { writable } from "svelte/store"; export const navigating = writable(null); export const page = writable({ data: {}, url: new URL(location.href) });');
  await write("svelte", `<script lang="ts">
    import Layout from './src/routes/+layout.svelte'; import Workspaces from './src/routes/workspaces/+page.svelte';
    const params = new URLSearchParams(location.search);
    const personas = ${JSON.stringify(personas)};
    const data = personas[params.get('as') || 'creator'];
  </script>
  <Layout {data}>
    {#if params.get('page') === 'workspaces'}<Workspaces data={{ ...data, ...${JSON.stringify(workspacesData)} }} />{:else}<p>Isi halaman</p>{/if}
  </Layout>`);
  await write("ts", `import { mount } from 'svelte'; import App from './${prefix}.svelte'; import './src/app.css'; mount(App, { target: document.getElementById('app')! });`);
  await write("html", `<html><head><meta name="viewport" content="width=device-width,initial-scale=1"></head><body><div id="app"></div><script type="module" src="/${prefix}.ts"></script></body></html>`);
  await write("vite.ts", `import {defineConfig} from 'vite'; import {svelte} from '@sveltejs/vite-plugin-svelte'; import tailwindcss from '@tailwindcss/vite'; export default defineConfig({publicDir:'static', plugins:[tailwindcss(),svelte({configFile:false})],resolve:{alias:{'$lib':${JSON.stringify(resolve(root, "src/lib"))},'$app/navigation':${JSON.stringify(resolve(root, `${prefix}.nav.ts`))},'$app/stores':${JSON.stringify(resolve(root, `${prefix}.stores.ts`))}}},server:{host:'127.0.0.1',port:${port},strictPort:true}});`);
  const server = Bun.spawn([process.execPath, "x", "vite", "--config", `${prefix}.vite.ts`], { cwd: root, stdout: "ignore", stderr: "ignore" });
  const browser = await chromium.launch({ headless: true, ...(process.env.CHROME_PATH ? { executablePath: process.env.CHROME_PATH } : {}), args: ["--no-sandbox"] });
  const shots = "/tmp/mokusocial-workspaces-validation";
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
    const navLabels = () => page.getByRole("navigation", { name: "Navigasi utama" }).getByRole("link").allInnerTexts();
    const navHeadings = () => page.locator('#sidebar-menu [data-sidebar="group-label"]').allInnerTexts();

    // Creator: Dashboard, Konten and Aset in the nav, no group headings (create is the "Buat konten" button).
    await open("as=creator");
    expect(await navLabels()).toEqual(["Dashboard", "Konten", "Aset"]);
    expect(await navHeadings()).toEqual([]);
    await expect(page.getByRole("link", { name: "Buat konten" }).first().isVisible()).resolves.toBe(true);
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

    // Workspace admin: the workspace settings, not the app settings; one workspace -> a static label.
    await open("as=wsadmin");
    expect(await navLabels()).toEqual(["Dashboard", "Konten", "Aset", "Sumber otomatis", "Template", "Brand", "Brand kit", "Profil caption", "Akun publikasi"]);
    expect(await navHeadings()).toEqual(["Workspace"]);
    expect(await page.locator(".app-workspace-switcher__static").innerText()).toContain("Seputarotaku");

    // App Admin: everything.
    await open("as=appadmin");
    expect(await navLabels()).toEqual(["Dashboard", "Konten", "Aset", "Sumber otomatis", "Template", "Brand", "Brand kit", "Profil caption", "Akun publikasi", "Antrian proses", "Workspace", "Pengguna", "Bank template", "Pengaturan"]);
    expect(await navHeadings()).toEqual(["Workspace", "Admin aplikasi"]);
    await page.screenshot({ path: `${shots}/appadmin-nav.png` });

    // /workspaces: members per workspace, add a member, change a role, create a workspace.
    calls.length = 0;
    await open("as=appadmin&page=workspaces");
    await page.getByRole("heading", { name: "Workspace", level: 1 }).waitFor();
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
    await open("as=appadmin&page=workspaces");
    await page.getByRole("heading", { name: "Workspace", level: 1 }).waitFor();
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
