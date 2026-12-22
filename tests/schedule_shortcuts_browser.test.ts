import { expect, test } from "bun:test";
import { createRequire } from "node:module";
import { mkdir, unlink, writeFile } from "node:fs/promises";
import { resolve } from "node:path";
import { viteAliases } from "./helpers/vite-aliases";
const { chromium } = createRequire(new URL("../apps/web/package.json", import.meta.url))("playwright");

/** The wizard's Waktu step: "+30 menit", "+1 jam" and "+2 jam" fill the schedule from this moment. */
const PORT = 3144, NAME = "schedule-shortcuts-validation";

test("the schedule shortcuts fill the field that long from now and clear the warning", async () => {
  const root = resolve("apps/web");
  const files: string[] = [];
  const write = async (ext: string, body: string) => { const file = resolve(root, `${NAME}.${ext}`); files.push(file); await writeFile(file, body); };
  await write("vite.ts", `import { defineConfig } from "vite"; import { svelte } from "@sveltejs/vite-plugin-svelte"; import tailwindcss from "@tailwindcss/vite"; export default defineConfig({publicDir:"static",plugins:[tailwindcss(),svelte({configFile:false})],resolve:{alias:${JSON.stringify(viteAliases(root))}},server:{host:"127.0.0.1",port:${PORT},strictPort:true}});`);
  await write("html", `<html><head><meta name="viewport" content="width=device-width,initial-scale=1"></head><body class="p-4"><div id="app"></div><script type="module" src="/${NAME}.ts"></script></body></html>`);
  await write("ts", `
    import { createRawSnippet, mount } from 'svelte';
    import PostWizard from './src/lib/components/publish/PostWizard.svelte';
    import './src/app.css';
    if (new URLSearchParams(location.search).has('dark')) document.documentElement.classList.add('dark');
    mount(PostWizard, { target: document.getElementById('app')!, props: {
      accounts: [{ id: 'ig', platform: 'instagram', username: 'uji', status: 'connected' }], start: 4, onCreated: () => {}, payload: () => ({ outputId: 'out' }), caption: 'Uji',
      files: [{ storageKey: 'uji.mp4', kind: 'video', type: 'video', mimeType: 'video/mp4', width: 1080, height: 1920, duration: 20, sizeBytes: 1000000 }],
      media: createRawSnippet(() => ({ render: () => '<p>Media</p>' })),
    } as any });
  `);
  const server = Bun.spawn([process.execPath, "x", "vite", "--config", `${NAME}.vite.ts`], { cwd: root, stdout: "ignore", stderr: "ignore" });
  const browser = await chromium.launch({ headless: true, ...(process.env.CHROME_PATH ? { executablePath: process.env.CHROME_PATH } : {}), args: ["--no-sandbox"] });
  const shots = process.env.SCHEDULE_SHOTS;
  if (shots) await mkdir(shots, { recursive: true });
  try {
    const base = `http://127.0.0.1:${PORT}/${NAME}.html`;
    for (let attempt = 0; attempt < 80; attempt++) { try { if ((await fetch(base)).ok) break; } catch {} await Bun.sleep(500); }
    const errors: string[] = [];
    // The browser's own zone is not the app's: the field is read in the app's (WIB).
    const context = await browser.newContext({ viewport: { width: 1440, height: 1000 }, timezoneId: "America/New_York" });
    await context.route("**/api/**", (route: any) => route.fulfill({ json: {} }));
    const page = await context.newPage();
    page.on("pageerror", (error: Error) => errors.push(error.message));
    await page.goto(base);
    await page.getByRole("radio", { name: /Jadwalkan/ }).click({ timeout: 40_000 }).catch((error: Error) => { throw new Error(`${error.message}\n${errors.join("\n")}`); });
    const field = page.locator("#post-when"), shortcuts = page.getByRole("group", { name: "Jadwalkan dari sekarang" });
    expect(await shortcuts.getByRole("button").allInnerTexts()).toEqual(["+30 menit", "+1 jam", "+2 jam"]);
    await field.fill("");
    await page.getByText("Pilih waktu jadwal minimal 1 menit dari sekarang.").waitFor();
    for (const [label, minutes] of [["+30 menit", 30], ["+1 jam", 60], ["+2 jam", 120]] as const) {
      await shortcuts.getByRole("button", { name: label }).click();
      const ahead = (Date.parse(`${await field.inputValue()}:00+07:00`) - Date.now()) / 60_000;
      expect(ahead).toBeGreaterThan(minutes - 1.1);
      expect(ahead).toBeLessThan(minutes + 1.1);
      expect(await page.getByText("Pilih waktu jadwal minimal 1 menit dari sekarang.").count()).toBe(0);
    }
    for (const [width, dark] of [[1440, false], [768, false], [375, false], [375, true]] as const) {
      await page.setViewportSize({ width, height: 900 });
      if (dark) { await page.goto(`${base}?dark`); await page.getByRole("radio", { name: /Jadwalkan/ }).click(); }
      expect([width, dark, await page.evaluate(() => document.documentElement.scrollWidth - document.documentElement.clientWidth)]).toEqual([width, dark, 0]);
      if (shots) await page.screenshot({ path: resolve(shots, `waktu-${width}${dark ? "-dark" : ""}.png`) });
    }
    expect(errors).toEqual([]);
  } finally {
    await browser.close();
    server.kill();
    for (const file of files) await unlink(file).catch(() => {});
  }
}, 180_000);
