import { expect, test } from "bun:test";
import { createRequire } from "node:module";
import { writeFile, unlink, mkdir } from "node:fs/promises";
import { resolve } from "node:path";
const { chromium } = createRequire(new URL("../apps/web/package.json", import.meta.url))("playwright");

/**
 * Easy mode with the pages mounted on fixture data (the API and the worker are answered by the
 * test), as a creator, at 1440 and 375 px: the creation flow with a link and the template cards
 * (disabled templates never shown), the worker's progress, a failure and its retry, then the
 * easy review (fields → PATCH and preview, Render → Download + Cover) and Edit lanjutan and back
 * with the remembered mode. The end-to-end version against a real server is easy_mode_e2e.test.ts.
 * Screenshots: EVIDENCE_DIR or /tmp/mokusocial-easy-mode-validation.
 */
test("easy mode: creation flow, progress, failure and retry, review, render, mode switch", async () => {
  const root = resolve("apps/web"), prefix = "easy-mode-validation", port = 3164;
  const files: string[] = [];
  const write = async (name: string, body: string) => { const file = resolve(root, `${prefix}.${name}`); files.push(file); await writeFile(file, body); };
  const caption = { id: "cap1", contentId: "fixture", createdAt: "2026-10-13T10:00:00Z", structuredContent: { headline: "Saran **AI** untuk judul", copyright: ["© Studio Contoh"] }, renderedContent: "Caption AI untuk klip ini.\n\n#Anime", generationMetadata: { usedAI: true } };
  const processing = () => ({
    content: { id: "fixture", title: "TikTok Video 1", sourceType: "tiktok", sourceUrl: "https://www.tiktok.com/@a/video/1", contentStatus: "preparing", context: "" },
    outputs: [{ id: "video", contentId: "fixture", type: "video", templateId: "tmpl_mokultur_white_reels", name: "Reels", status: "draft", config: { layoutStyle: "mokultur-white", requestedAtCreate: true, headline: "Judul awal **tebal**", category: "Anime", source: "© Pemilik" } }],
    slides: [], assets: [], captions: [], metadata: [], approvals: [], publications: [], auditLogs: [], socialAccounts: [], captionTrigger: "CAPTION",
    templates: [
      { id: "tmpl_mokultur_white_reels", type: "video", isActive: true, name: "Classic White", defaultConfig: {} },
      { id: "tmpl_mokultur_highlight", type: "video", isActive: true, name: "Highlight", defaultConfig: {} },
      { id: "tmpl_mokultur_reels_card", type: "video", isActive: false, name: "Reels Card (nonaktif)", defaultConfig: {} },
    ],
    editorMode: "easy",
  });
  let fixture: any = processing();
  const create = {
    editorMode: "easy", templateUses: { tmpl_mokultur_highlight: 2 },
    workspaceTemplates: [
      { id: "tmpl_mokultur_white_reels", name: "Classic White", isActive: true },
      { id: "tmpl_mokultur_highlight", name: "Highlight", isActive: true },
      { id: "tmpl_mokultur_reels_card", name: "Reels Card", isActive: false },
      { id: "tmpl_mokultur_music_lyrics", name: "Music", isActive: false },
      { id: "tmpl_mokultur_single_image", name: "Single Image", isActive: true },
    ],
    easyTemplates: [
      { id: "tmpl_mokultur_white_reels", name: "Classic White", type: "video", defaultConfig: {} },
      { id: "tmpl_mokultur_highlight", name: "Highlight", type: "video", defaultConfig: {} },
      { id: "tmpl_mokultur_single_image", name: "Single Image", type: "carousel", defaultConfig: {} },
    ],
  };
  await write("nav.ts", "export const invalidateAll = async () => { await (window as any).__refresh?.(); }; export const goto = async (url: string) => { (window as any).__goto = url; };");
  await write("stores.ts", 'import { writable } from "svelte/store"; export const navigating = writable(null); export const page = writable({ data: { user: { id: "u_creator", role: "editor", name: "Kreator" }, workspaceRole: "creator" }, url: new URL("http://localhost/content/fixture") });');
  await write("svelte", `<script lang="ts">
    import Detail from './src/routes/content/[id]/+page.svelte'; import Create from './src/routes/content/new/+page.svelte';
    let data: any = null;
    const mode = new URLSearchParams(location.search).get('mode');
    (window as any).__refresh = async () => { data = await (await fetch('/api/content/fixture')).json(); };
    if (mode !== 'create') (window as any).__refresh();
  </script>
  {#if mode === 'create'}<Create data={${JSON.stringify(create)}} />{:else if data}<Detail {data} />{/if}`);
  await write("ts", `import { mount } from 'svelte'; import App from './${prefix}.svelte'; import './src/app.css'; mount(App, { target: document.getElementById('app')! });`);
  await write("html", `<html><head><meta name="viewport" content="width=device-width,initial-scale=1"></head><body><div id="app"></div><script type="module" src="/${prefix}.ts"></script></body></html>`);
  await write("vite.ts", `import {defineConfig} from 'vite'; import {svelte} from '@sveltejs/vite-plugin-svelte'; import tailwindcss from '@tailwindcss/vite'; export default defineConfig({publicDir:'static', plugins:[tailwindcss(),svelte({configFile:false})],resolve:{alias:{'$lib':${JSON.stringify(resolve(root, "src/lib"))},'$app/navigation':${JSON.stringify(resolve(root, `${prefix}.nav.ts`))},'$app/stores':${JSON.stringify(resolve(root, `${prefix}.stores.ts`))}}},server:{host:'127.0.0.1',port:${port},strictPort:true}});`);
  const server = Bun.spawn([process.execPath, "x", "vite", "--config", `${prefix}.vite.ts`], { cwd: root, stdout: "ignore", stderr: "ignore" });
  const browser = await chromium.launch({ headless: true, ...(process.env.CHROME_PATH ? { executablePath: process.env.CHROME_PATH } : {}), args: ["--no-sandbox"] });
  const shots = process.env.EVIDENCE_DIR || "/tmp/mokusocial-easy-mode-validation";
  const errors: string[] = [];
  const calls: Array<{ method: string; path: string; body: any }> = [];
  try {
    for (let i = 0; i < 60; i++) { try { if ((await fetch(`http://127.0.0.1:${port}/${prefix}.html`)).ok) break; } catch {} await Bun.sleep(500); }
    await mkdir(shots, { recursive: true });
    const svg = '<svg xmlns="http://www.w3.org/2000/svg" width="1280" height="720"><rect width="1280" height="720" fill="#3d5c65"/><circle cx="640" cy="360" r="200" fill="#bd9b74"/></svg>';
    const routeApi = async (route: any) => {
      const request = route.request(), url = new URL(request.url());
      const body = request.method() === "GET" ? null : (request.headers()["content-type"] || "").includes("json") ? request.postDataJSON() : request.postData();
      calls.push({ method: request.method(), path: url.pathname, body });
      if (url.pathname.startsWith("/api/storage/")) return route.fulfill({ contentType: "image/svg+xml", body: svg });
      if (request.method() === "POST" && url.pathname === "/api/content") return route.fulfill({ status: 201, json: { content: { id: "fixture" }, created: true, outputs: [{ id: "video", type: "video" }] } });
      if (request.method() === "POST" && url.pathname === "/api/content/fixture/process") { fixture.content.contentStatus = "preparing"; return route.fulfill({ status: 202, json: { job: { id: "job2" } } }); }
      if (request.method() === "PATCH" && url.pathname === "/api/outputs/video") { fixture.outputs[0] = { ...fixture.outputs[0], ...body, status: fixture.outputs[0].status === "rendered" ? "ready" : fixture.outputs[0].status }; return route.fulfill({ json: { output: fixture.outputs[0] } }); }
      if (request.method() === "POST" && url.pathname === "/api/outputs/video/render") { fixture.outputs[0].status = "rendering"; return route.fulfill({ json: { mode: "server", jobId: "job3", outputId: "video" } }); }
      if (request.method() === "POST" && url.pathname === "/api/content/fixture/captions") {
        const next = { ...caption, id: "cap2", renderedContent: "Caption baru yang ditulis ulang.\n\n#Anime" };
        fixture.captions = [next, ...fixture.captions];
        return route.fulfill({ json: { caption: next } });
      }
      if (request.method() === "PATCH") return route.fulfill({ json: { success: true } });
      return route.fulfill({ json: fixture });
    };
    /** Scrolls like a phone user: the control lands just under the sticky preview, above the action dock. */
    const tap = async (locator: any) => {
      // Instant scroll, repeated: the preview only sticks once scrolled, which moves its bottom edge.
      await locator.evaluate((element: HTMLElement) => {
        for (let i = 0; i < 3; i++) {
          const stage = document.querySelector(".studio-stage");
          const sticky = stage && getComputedStyle(stage).position === "sticky" ? stage.getBoundingClientRect().bottom : 0;
          window.scrollBy({ top: element.getBoundingClientRect().top - sticky - 12, behavior: "instant" as ScrollBehavior });
        }
      });
      await locator.click();
    };
    const open = async (width: number, height: number, query = "") => {
      const context = await browser.newContext({ viewport: { width, height } });
      await context.grantPermissions(["clipboard-read", "clipboard-write"], { origin: `http://127.0.0.1:${port}` });
      const page = await context.newPage();
      page.on("pageerror", (error: Error) => errors.push(error.message));
      await page.route("**/api/**", routeApi);
      await page.goto(`http://127.0.0.1:${port}/${prefix}.html${query}`);
      return { context, page };
    };

    for (const [width, height, tag] of [[1440, 900, "desktop"], [375, 812, "phone"]] as const) {
      fixture = processing();
      calls.length = 0;
      // --- Creation: link → video templates of the workspace, most used pre-selected → Mulai ---
      const { context, page } = await open(width, height, "?mode=create");
      await page.getByRole("heading", { name: "Buat konten" }).waitFor();
      expect(await page.getByRole("button", { name: "Mulai" }).isDisabled()).toBe(true);
      // A wrong link is explained before anything is sent.
      await page.locator("#easy-link").fill("tiktok.com/video");
      await page.getByRole("alert").filter({ hasText: "https://" }).waitFor();
      expect(await page.getByRole("button", { name: "Mulai" }).isDisabled()).toBe(true);
      await page.locator("#easy-link").fill("https://www.tiktok.com/@a/video/1");
      const cards = page.locator('[role="radio"][data-template-id]');
      await cards.first().waitFor();
      expect(await cards.evaluateAll((nodes: HTMLElement[]) => nodes.map((node) => node.dataset.templateId))).toEqual(["tmpl_mokultur_white_reels", "tmpl_mokultur_highlight"]);
      for (const disabled of ["tmpl_mokultur_reels_card", "tmpl_mokultur_music_lyrics"]) expect(await page.locator(`[data-template-id="${disabled}"]`).count()).toBe(0);
      expect(await page.locator('[data-template-id="tmpl_mokultur_highlight"]').getAttribute("aria-checked")).toBe("true");
      await page.locator('[data-template-id="tmpl_mokultur_highlight"]').focus();
      await page.keyboard.press("ArrowLeft");
      expect(await page.locator('[data-template-id="tmpl_mokultur_white_reels"]').getAttribute("aria-checked")).toBe("true");
      await page.waitForTimeout(600);
      await page.screenshot({ path: `${shots}/create-link-${tag}.png` });
      await page.getByRole("button", { name: "Mulai" }).click();
      await page.waitForFunction(() => Boolean((window as any).__goto));
      expect(await page.evaluate(() => (window as any).__goto)).toBe("/content/fixture?output=video");
      expect(calls.find((call) => call.method === "POST" && call.path === "/api/content")?.body).toEqual({ sourceType: "url", sourceUrl: "https://www.tiktok.com/@a/video/1", outputs: [{ format: "video", templateId: "tmpl_mokultur_white_reels" }] });
      await context.close();

      // --- Progress while the worker prepares, a failure with retry, then the review ---
      const review = await open(width, height);
      const p = review.page;
      await p.getByRole("heading", { name: "Menyiapkan konten…" }).waitFor();
      expect(await p.getByRole("status").filter({ hasText: "Mengunduh video dari TikTok…" }).count()).toBe(1);
      expect(await p.locator(".editor-action-dock").count()).toBe(0);
      await p.screenshot({ path: `${shots}/progress-${tag}.png` });
      fixture.content.contentStatus = "ingest_failed";
      fixture.auditLogs = [{ id: "a1", eventType: "content.import_failed", entityType: "content", createdAt: "2026-10-13T10:00:00Z", details: { message: "ERROR: [TikTok] 1: Unable to extract webpage video data" } }];
      await p.getByRole("heading", { name: "Video belum bisa diambil" }).waitFor({ timeout: 10_000 });
      await p.getByText("Detail teknis").click();
      await p.getByText("Unable to extract webpage video data").waitFor();
      await p.screenshot({ path: `${shots}/failed-${tag}.png` });
      await p.getByRole("button", { name: "Coba lagi" }).click();
      await p.getByRole("heading", { name: "Menyiapkan konten…" }).waitFor();
      expect(calls.some((call) => call.method === "POST" && call.path === "/api/content/fixture/process")).toBe(true);
      // The worker finishes: clip, caption, the reel points at the clip.
      fixture.content = { ...fixture.content, contentStatus: "editing", title: "Klip pilihan minggu ini" };
      fixture.assets = [{ id: "clip", contentId: "fixture", role: "source", type: "image", mimeType: "image/svg+xml", storageKey: "clip.svg", originalFilename: "clip.svg", width: 1280, height: 720 }];
      fixture.captions = [caption];
      fixture.outputs[0] = { ...fixture.outputs[0], config: { ...fixture.outputs[0].config, mediaAssetId: "clip", requestedAtCreate: false } };
      const headline = p.locator("#easy-video-headline");
      await headline.waitFor({ timeout: 10_000 });
      expect(await p.getByRole("button", { name: "Mode mudah" }).getAttribute("aria-pressed")).toBe("true");
      expect(await p.getByRole("tab", { name: "Caption" }).count()).toBe(0);
      // Preview first: above the fields on phones, left of them on desktop.
      const previewBox = await p.locator(".canva-preview-panel").boundingBox();
      const fieldBox = await headline.boundingBox();
      if (tag === "phone") expect(previewBox.y).toBeLessThan(fieldBox.y); else expect(previewBox.x).toBeLessThan(fieldBox.x);
      await p.waitForTimeout(600);
      await p.screenshot({ path: `${shots}/review-${tag}.png` });

      // --- Fields: autosave through PATCH /api/outputs/:id and the preview follows ---
      await headline.fill("Klip **terbaik** minggu ini");
      await p.waitForFunction(() => document.querySelector('[data-cw-part="headline"]')?.textContent?.includes("Klip terbaik minggu ini"));
      await p.waitForTimeout(800);
      expect(fixture.outputs[0].config.headline).toBe("Klip **terbaik** minggu ini");
      expect(await p.locator('[data-cw-part="headline"] strong').innerText()).toBe("terbaik");
      await tap(p.getByRole("button", { name: "Pakai" }).first());
      await p.waitForTimeout(800);
      expect(fixture.outputs[0].config.headline).toBe("Saran **AI** untuk judul");
      await tap(p.getByRole("button", { name: "Sedang", exact: true }));
      await p.waitForTimeout(800);
      expect(fixture.outputs[0].config.mediaScale).toBe(0.9);
      // Caption: copy and rewrite through the existing caption endpoint.
      await tap(p.getByRole("button", { name: "Salin", exact: true }));
      await p.getByRole("button", { name: "Tersalin", exact: true }).waitFor();
      expect(await p.evaluate(() => navigator.clipboard.readText())).toBe(caption.renderedContent);
      await tap(p.getByRole("button", { name: "Tulis ulang" }));
      await p.getByText("Caption baru yang ditulis ulang.").waitFor();
      await p.screenshot({ path: `${shots}/review-edited-${tag}.png` });

      // --- Render → Download MP4 and Cover ---
      const renderButton = tag === "phone" ? p.locator(".editor-action-dock").getByRole("button", { name: "Render video" }) : p.locator(".studio-toolbar").getByRole("button", { name: "Render video" });
      await renderButton.click();
      await p.getByRole("button", { name: "Merender…" }).first().waitFor();
      expect(calls.some((call) => call.method === "POST" && call.path === "/api/outputs/video/render")).toBe(true);
      fixture.outputs[0] = { ...fixture.outputs[0], status: "rendered", activeRenderId: "r1" };
      fixture.assets = [...fixture.assets,
        { id: "out-mp4", contentId: "fixture", outputId: "video", renderId: "r1", role: "render", type: "video", mimeType: "video/mp4", storageKey: "render.mp4", originalFilename: "Klip.mp4", position: 1 },
        { id: "out-cover", contentId: "fixture", outputId: "video", renderId: "r1", role: "cover", type: "image", mimeType: "image/jpeg", storageKey: "cover.jpg", originalFilename: "Klip-cover.jpg" }];
      const scope = tag === "phone" ? p.locator(".editor-action-dock") : p.locator(".studio-toolbar");
      const download = scope.getByRole("link", { name: "Download MP4" });
      await download.waitFor({ timeout: 10_000 });
      expect(await download.getAttribute("href")).toContain("/api/storage/render.mp4?download=1");
      expect(await scope.getByRole("link", { name: "Cover" }).getAttribute("href")).toContain("/api/storage/cover.jpg?download=1");
      if (tag === "phone") {
        const dock = await p.locator(".editor-action-dock").boundingBox();
        expect(dock.y + dock.height).toBeLessThanOrEqual(height);
        expect(await p.evaluate(() => document.documentElement.scrollWidth)).toBeLessThanOrEqual(375);
      }
      await p.screenshot({ path: `${shots}/rendered-${tag}.png` });

      // --- Edit lanjutan and back; the choice is remembered for this user ---
      await p.getByRole("button", { name: "Edit lanjutan" }).click();
      await p.getByRole("tab", { name: "Caption" }).waitFor();
      expect(await p.evaluate(() => decodeURIComponent(document.cookie))).toContain("mokusocial_editor_mode=u_creator:full");
      await p.waitForTimeout(500);
      await p.screenshot({ path: `${shots}/full-editor-${tag}.png` });
      await p.getByRole("button", { name: "Mode mudah" }).click();
      await headline.waitFor();
      expect(await headline.inputValue()).toBe("Saran **AI** untuk judul");
      expect(await p.evaluate(() => decodeURIComponent(document.cookie))).toContain("mokusocial_editor_mode=u_creator:easy");
      await review.context.close();
    }
    expect(errors).toEqual([]);
  } finally {
    await browser.close();
    server.kill();
    await Promise.all(files.map((file) => unlink(file).catch(() => undefined)));
  }
}, 240_000);
