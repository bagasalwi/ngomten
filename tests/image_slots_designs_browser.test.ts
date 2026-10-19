import { afterAll, beforeAll, describe, expect, test } from "bun:test";
import { createRequire } from "node:module";
import fs from "node:fs/promises";
import os from "node:os";
import path from "node:path";
import { dbTestsAllowed, isDisposableDatabase } from "./helpers/db-guard";

/**
 * Image slots in the editorial image templates (click to select, Ctrl+V paste, drop), in the real
 * full editor and easy mode, against a running server on the preview database:
 *   RUN_IMAGE_SLOTS_E2E=1 IMAGE_SLOTS_E2E_URL=http://127.0.0.1:3183 [IMAGE_SLOTS_EVIDENCE_DIR=<dir>] \
 *     bun --env-file=.env.preview test tests/image_slots_designs_browser.test.ts
 * Seeds a disposable workspace with one content and three outputs: Single Image (no image yet),
 * News New (one of three sources) and a Classic White carousel (three pages, the third without an
 * image, the first with a custom footer to upload). Removes it, its uploads and branding files.
 */
const allowed = dbTestsAllowed("RUN_IMAGE_SLOTS_E2E");
const BASE = (process.env.IMAGE_SLOTS_E2E_URL || "http://127.0.0.1:3183").replace(/\/$/, "");
const SHOTS = process.env.IMAGE_SLOTS_EVIDENCE_DIR || path.join(os.tmpdir(), "image-slots-evidence");
import { openTask } from "./helpers/studio-tasks";
const { chromium } = createRequire(new URL("../apps/web/package.json", import.meta.url))("playwright");
const PLACEHOLDER = "Klik atau Ctrl+V untuk menempel gambar";

const token = `${Date.now().toString(36)}${Math.random().toString(36).slice(2, 5)}`;
let mods: Record<string, any> = {};
let browser: any;
let tmp = "";
const fx = {
  workspaceId: "", userId: "", session: "", contentId: "", assetIds: [] as string[], storageKeys: [] as string[], pngs: [] as string[],
  single: { outputId: "", slideIds: [] as string[] }, news: { outputId: "", slideIds: [] as string[] }, white: { outputId: "", slideIds: [] as string[] },
};

async function run(command: string[]) {
  const proc = Bun.spawn(command, { stdout: "ignore", stderr: "pipe" });
  if (await proc.exited !== 0) throw new Error(`${command[0]} failed: ${await new Response(proc.stderr).text()}`);
}
async function until<T>(label: string, fn: () => Promise<T | null | undefined | false>, timeout = 20_000): Promise<T> {
  const start = Date.now();
  for (;;) {
    const value = await fn().catch(() => null);
    if (value) return value as T;
    if (Date.now() - start > timeout) throw new Error(`Timed out waiting for ${label}`);
    await Bun.sleep(200);
  }
}
async function storedSlide(id: string): Promise<any> {
  const { db, schema } = mods.db;
  const { eq } = mods.drizzle;
  const [slide] = await db.select().from(schema.carouselSlides).where(eq(schema.carouselSlides.id, id));
  return slide;
}
async function storageUrl(assetId: string): Promise<string> {
  const { db, schema } = mods.db;
  const { eq } = mods.drizzle;
  const [asset] = await db.select({ key: schema.mediaAssets.storageKey }).from(schema.mediaAssets).where(eq(schema.mediaAssets.id, assetId));
  return `/api/storage/${asset.key}`;
}
async function open(outputId: string, width: number, height: number, options: { easy?: boolean; touch?: boolean } = {}) {
  const ctx = await browser.newContext({ viewport: { width, height }, ...(options.touch ? { hasTouch: true, isMobile: true } : {}) });
  await ctx.addCookies([
    { name: "mokusocial_session", value: fx.session, url: BASE },
    { name: "mokusocial_workspace", value: fx.workspaceId, url: BASE },
    ...(options.easy ? [{ name: "mokusocial_editor_mode", value: `${fx.userId}:easy`, url: BASE }] : []),
  ]);
  const page = await ctx.newPage();
  const errors: string[] = [];
  page.on("pageerror", (error: Error) => errors.push(error.message));
  const uploads: string[] = [];
  page.on("request", (request: any) => { if (request.method() === "POST" && /\/assets$|\/api\/branding\/upload$/.test(request.url())) uploads.push(request.url()); });
  await page.goto(`${BASE}/content/${fx.contentId}?output=${outputId}`);
  return { ctx, page, errors, uploads };
}
/** The main preview's sandboxed frame, once its layout is done. */
async function previewFrame(page: any, selector = ".carousel-preview") {
  const handle = await page.locator(`${selector} iframe.editorial-preview-frame`).first().elementHandle();
  const frame = await handle.contentFrame();
  await frame.waitForFunction(() => document.body.dataset.layoutReady === "true");
  return frame;
}
const slotsIn = (frame: any) => frame.locator("[data-slot]").evaluateAll((els: Element[]) => els.map((el) => `${el.getAttribute("data-slot")}${el.hasAttribute("data-slot-empty") ? ":empty" : ""}`));
const base64 = async (file: string) => (await fs.readFile(file)).toString("base64");
/** A synthetic paste: `pngs` as base64 PNGs and/or `text`, dispatched on `target` (selector) or the document. */
const PASTE = ({ pngs, text, target }: { pngs: string[]; text?: string; target?: string }) => {
  const transfer = new DataTransfer();
  pngs.forEach((b64, i) => transfer.items.add(new File([Uint8Array.from(atob(b64), (c) => c.charCodeAt(0))], `image-${i}.png`, { type: "image/png" })));
  if (text) transfer.setData("text/plain", text);
  const element = target ? document.querySelector(target)! : document;
  element.dispatchEvent(new ClipboardEvent("paste", { clipboardData: transfer, bubbles: true, cancelable: true }));
};
const DROP = ({ b64, target }: { b64: string; target: string }) => {
  const transfer = new DataTransfer();
  transfer.items.add(new File([Uint8Array.from(atob(b64), (c) => c.charCodeAt(0))], "drop.png", { type: "image/png" }));
  const element = document.querySelector(target)!;
  element.dispatchEvent(new DragEvent("dragover", { dataTransfer: transfer, bubbles: true, cancelable: true }));
  element.dispatchEvent(new DragEvent("drop", { dataTransfer: transfer, bubbles: true, cancelable: true }));
};
const shot = (page: any, name: string) => page.screenshot({ path: path.join(SHOTS, `${name}.png`) });
const outline = (page: any) => page.locator("[data-slot-outline]");
const bar = (page: any) => page.getByTestId("image-slot-bar");
const S = (slideId: string, key: string) => `slides.${slideId}.${key}`;
/** The slot's control in the inspector is pressed (ink) and inside the inspector's visible area. */
async function controlShown(page: any, key: string) {
  const control = page.locator(`.carousel-media-controls [data-slot-control="${key}"]`).first();
  await control.waitFor();
  await until(`${key} control in view`, async () => {
    const inView = await control.evaluate((el: Element) => {
      let panel = el.parentElement;
      while (panel && panel !== document.body && !(/(auto|scroll)/.test(getComputedStyle(panel).overflowY) && panel.scrollHeight > panel.clientHeight)) panel = panel.parentElement;
      const box = el.getBoundingClientRect(), view = panel && panel !== document.body ? panel.getBoundingClientRect() : { top: 0, bottom: innerHeight };
      return box.top >= view.top - 1 && box.top < view.bottom - 20;
    });
    return inView;
  }, 5_000);
  return control;
}

describe.skipIf(!allowed)("Image slots in the editorial image templates (browser)", () => {
  beforeAll(async () => {
    if (!isDisposableDatabase()) throw new Error("preview database only");
    mods = {
      db: await import("../packages/database/src"),
      drizzle: await import("drizzle-orm"),
      engine: await import("../packages/content-engine/src"),
      storage: await import("../packages/storage/src"),
      admin: await import("../apps/web/src/lib/server/workspace-admin"),
      auth: await import("../apps/web/src/lib/server/auth"),
      plan: await import("../apps/web/src/lib/server/output-plan"),
    };
    const { db, schema } = mods.db;
    const { asc, eq } = mods.drizzle;
    const storage = mods.storage.getStorageProvider();
    await fs.mkdir(SHOTS, { recursive: true });
    tmp = await fs.mkdtemp(path.join(os.tmpdir(), "image-slots-designs-e2e-"));

    const workspace = await mods.admin.createWorkspace({ name: `Slot Design ${token}`, slug: `slot-design-${token}` });
    fx.workspaceId = workspace.id;
    const [first] = await db.select({ brand: schema.workspaces.brand }).from(schema.workspaces).orderBy(asc(schema.workspaces.createdAt)).limit(1);
    if (first?.brand) await db.update(schema.workspaces).set({ brand: first.brand }).where(eq(schema.workspaces.id, workspace.id));
    fx.userId = `usr_slotd_${token}`;
    await db.insert(schema.users).values({ id: fx.userId, email: `${fx.userId}@example.test`, username: fx.userId, name: "Editor Slot", role: "editor" });
    await mods.admin.setMember(workspace.id, fx.userId, "admin");
    fx.session = mods.auth.createSessionToken({ id: fx.userId, username: fx.userId, name: "Editor Slot", email: `${fx.userId}@example.test`, role: "editor", sessionVersion: 1 }, 0.1);

    const { content } = await mods.engine.contentEngine.createContent({ workspaceId: workspace.id, sourceType: "upload", sourceKey: `upload:slotd-${token}`, title: "Berita minggu ini", context: "Berita.", createdBy: fx.userId, enqueueProcessing: false });
    fx.contentId = content.id;
    for (const [i, color] of ["0x2E4A6B", "0x4B2E5E", "0x1E5B3A"].entries()) {
      const file = path.join(tmp, `source-${i}.png`);
      await run(["ffmpeg", "-y", "-v", "error", "-f", "lavfi", "-i", `color=c=${color}:s=960x720`, "-frames:v", "1", file]);
      const key = mods.storage.StoragePath.sourceMedia(content.id, `source-${i}-${token}.png`);
      await storage.putFile(key, file, "image/png");
      fx.storageKeys.push(key);
      const id = `ast_slotd_${i}_${token}`;
      await db.insert(schema.mediaAssets).values({ id, contentId: content.id, role: "source", type: "image", mimeType: "image/png", storageKey: key, originalFilename: `sumber-${i + 1}.png`, width: 960, height: 720, metadata: { sourceOrder: i } });
      fx.assetIds.push(id);
    }
    const slidesOf = async (outputId: string) => (await db.select({ id: schema.carouselSlides.id, position: schema.carouselSlides.position }).from(schema.carouselSlides).where(eq(schema.carouselSlides.outputId, outputId))).sort((a: any, b: any) => a.position - b.position).map((s: any) => s.id);
    const create = async (imageMode: "single" | "carousel", templateId: string, sourceAssetIds: string[]) => {
      const output = await mods.engine.contentEngine.createOutput(mods.plan.buildImageOutputInput({ contentId: content.id, imageMode, imageTemplateId: templateId, sourceAssetIds, title: "Judul berita minggu ini", summary: "Ringkasan singkat." }));
      return { outputId: output.id, slideIds: await slidesOf(output.id) };
    };
    // Single Image without an image (a placeholder), a crop the paste must keep.
    fx.single = await create("single", "tmpl_mokultur_single_image", []);
    await db.update(schema.carouselSlides).set({ content: { badge: "KULTUR", title: "Judul berita minggu ini", image: "", source: "", author: "Editor Slot", bylinePrefix: "Oleh", cropX: 30, cropY: 70 } }).where(eq(schema.carouselSlides.id, fx.single.slideIds[0]));
    // News New with one of three sources.
    fx.news = await create("single", "tmpl_mokultur_news_new_images", [fx.assetIds[0]]);
    // Classic White carousel: three pages; the third without an image, the first with a custom footer to upload.
    fx.white = await create("carousel", "tmpl_mokultur_white_images", fx.assetIds);
    const third = await storedSlide(fx.white.slideIds[2]);
    await db.update(schema.carouselSlides).set({ content: { ...third.content, image: "" } }).where(eq(schema.carouselSlides.id, fx.white.slideIds[2]));
    const cover = await storedSlide(fx.white.slideIds[0]);
    await db.update(schema.carouselSlides).set({ styleOverrides: { ...(cover.styleOverrides || {}), footerType: "custom" } }).where(eq(schema.carouselSlides.id, fx.white.slideIds[0]));
    await db.update(schema.contents).set({ contentStatus: "editing" }).where(eq(schema.contents.id, content.id));

    for (const [i, color] of ["0xE0A030", "0x30A0E0", "0xA030E0", "0x30E0A0", "0xE03070", "0x70E030", "0x3070E0", "0xE07030"].entries()) {
      const file = path.join(tmp, `paste-${i}.png`);
      await run(["ffmpeg", "-y", "-v", "error", "-f", "lavfi", "-i", `color=c=${color}:s=640x480,drawbox=x=40:y=40:w=200:h=120:color=white@0.8:t=fill`, "-frames:v", "1", file]);
      fx.pngs.push(file);
    }
    const footer = path.join(tmp, "footer.png");
    await run(["ffmpeg", "-y", "-v", "error", "-f", "lavfi", "-i", "color=c=black@0.0:s=800x80,format=rgba,geq=r=20:g=20:b=20:a='if(between(Y,20,60),255,0)'", "-frames:v", "1", footer]);
    fx.pngs.push(footer);
    browser = await chromium.launch({ headless: true });
  }, 90_000);

  afterAll(async () => {
    await browser?.close();
    if (!mods.db) return;
    const { db, schema } = mods.db;
    const { eq } = mods.drizzle;
    const storage = mods.storage.getStorageProvider();
    const assets = fx.contentId ? await db.select().from(schema.mediaAssets).where(eq(schema.mediaAssets.contentId, fx.contentId)).catch(() => []) : [];
    for (const asset of assets) fx.storageKeys.push(asset.storageKey);
    if (fx.workspaceId) {
      await mods.admin.deleteWorkspace(fx.workspaceId, "cleanup");
      await db.delete(schema.auditLogs).where(eq(schema.auditLogs.entityId, fx.workspaceId)).catch(() => undefined);
      if (fx.contentId) await db.delete(schema.auditLogs).where(eq(schema.auditLogs.entityId, fx.contentId)).catch(() => undefined);
      for (const output of [fx.single, fx.news, fx.white]) if (output.outputId) await db.delete(schema.auditLogs).where(eq(schema.auditLogs.entityId, output.outputId)).catch(() => undefined);
    }
    if (fx.userId) await db.delete(schema.users).where(eq(schema.users.id, fx.userId)).catch(() => undefined);
    for (const key of fx.storageKeys) await storage.delete(key).catch(() => undefined);
    await fs.rm(path.join(process.env.STORAGE_LOCAL_DIR || "/nonexistent", "branding", fx.workspaceId.replace(/[^a-zA-Z0-9_-]/g, "_")), { recursive: true, force: true }).catch(() => undefined);
    await fs.rm(tmp, { recursive: true, force: true }).catch(() => undefined);
  }, 60_000);

  test("Single Image: placeholder, click, paste, no image, typing, Escape, drop, reload", async () => {
    const sid = fx.single.slideIds[0];
    const { ctx, page, errors, uploads } = await open(fx.single.outputId, 1440, 900);
    try {
      let frame = await previewFrame(page);
      expect(await slotsIn(frame)).toEqual([`${S(sid, "image")}:empty`]);
      expect(await frame.locator(".ms-slot-ph").innerText()).toBe(PLACEHOLDER);
      // Legible at the preview size: about 14 px text and a 40 px icon in the 360-px-wide frame.
      const sizes = await frame.locator(".ms-slot-ph").evaluate((el: Element) => ({ font: parseFloat(getComputedStyle(el).fontSize), icon: el.querySelector("svg")!.getBoundingClientRect().width, width: innerWidth }));
      const k = (await page.locator(".carousel-preview iframe.editorial-preview-frame").boundingBox()).width / sizes.width;
      expect(sizes.font * k).toBeGreaterThanOrEqual(12);
      expect(sizes.icon * k).toBeGreaterThanOrEqual(30);
      await shot(page, "designs-01-single-placeholder-1440");

      // 1. Click: outline over the photo, its control in Media & Gaya pressed and in view.
      await frame.locator(`[data-slot="${S(sid, "image")}"]`).click();
      await page.locator(`[data-slot-outline="${S(sid, "image")}"]`).waitFor();
      await bar(page).getByText("Gambar utama", { exact: true }).waitFor();
      const control = await controlShown(page, "image");
      expect(await control.locator(".media-slot-button").getAttribute("aria-pressed")).toBe("true");
      await shot(page, "designs-02-single-selected-1440");

      // 2. Ctrl+V in the frame: a content image in the slide's `image`; the crop stays.
      await frame.evaluate(PASTE, { pngs: [await base64(fx.pngs[0])] });
      await bar(page).getByText("Gambar utama diganti.").waitFor({ timeout: 20_000 });
      const pasted = await until("image stored", async () => (await storedSlide(sid)).content.image);
      expect(pasted).toMatch(/^ast_editor_/);
      expect((await storedSlide(sid)).content).toMatchObject({ cropX: 30, cropY: 70 });
      await frame.locator(`[data-slot="${S(sid, "image")}"]:not([data-slot-empty]) img`).waitFor();
      expect(await frame.locator(".ms-slot-ph").count()).toBe(0);
      await shot(page, "designs-03-single-pasted-1440");

      // 3. No image on the clipboard: the message, no upload.
      const uploadsBefore = uploads.length;
      await frame.evaluate(PASTE, { pngs: [], text: "https://example.com/gambar.png" });
      await page.getByRole("alert").filter({ hasText: "Clipboard tidak berisi gambar." }).waitFor();
      await shot(page, "designs-04-single-no-image-1440");

      // 4. Typing in the title: the browser's paste, no upload.
      await page.locator("#slide-field-2").focus();
      await page.evaluate(PASTE, { pngs: [await base64(fx.pngs[1])], target: "#slide-field-2" });
      await Bun.sleep(800);
      expect(uploads.length).toBe(uploadsBefore);

      // 5. Escape deselects.
      await page.keyboard.press("Escape");
      await outline(page).waitFor({ state: "detached" });
      expect(await page.locator(".media-slot-button[aria-pressed='true']").count()).toBe(0);

      // 6. Drop a file on the photo.
      await frame.evaluate(DROP, { b64: await base64(fx.pngs[2]), target: `[data-slot="${S(sid, "image")}"]` });
      await bar(page).getByText("Gambar utama diganti.").waitFor({ timeout: 20_000 });
      const dropped = await until("drop stored", async () => { const image = (await storedSlide(sid)).content.image; return image !== pasted && image; });

      // 7. Reload: the dropped image, no placeholder.
      await page.reload();
      frame = await previewFrame(page);
      expect(await frame.locator(`[data-slot="${S(sid, "image")}"] img`).getAttribute("src")).toBe(await storageUrl(dropped));
      expect(await frame.locator(".ms-slot-ph").count()).toBe(0);
      expect(errors).toEqual([]);
    } finally {
      await ctx.close();
    }
  }, 180_000);

  test("News New: all three sources, add buttons, a paste without a selection, drop, reload", async () => {
    const sid = fx.news.slideIds[0];
    const { ctx, page, errors } = await open(fx.news.outputId, 1440, 900);
    try {
      let frame = await previewFrame(page);
      expect(await slotsIn(frame)).toEqual([S(sid, "image"), `${S(sid, "secondaryImage")}:empty`, `${S(sid, "tertiaryImage")}:empty`]);
      // The empty sources are "+ Gambar 2/3" buttons: the one-image layout stays as the render has it.
      expect(await frame.locator(".media").getAttribute("class")).toContain("count-1");
      expect(await frame.locator(".ms-slot-add").allInnerTexts()).toEqual(["Gambar 2", "Gambar 3"]);
      await shot(page, "designs-05-news-new-adds-1440");

      // Nothing selected and no required slot empty: a paste asks for a click first.
      await page.evaluate(PASTE, { pngs: [await base64(fx.pngs[3])] });
      await bar(page).getByText("Klik kotak gambar di preview dulu, lalu tempel lagi.").waitFor();

      // Gambar 2: click its button, paste.
      await frame.locator(`[data-slot="${S(sid, "secondaryImage")}"]`).click();
      await page.locator(`[data-slot-outline="${S(sid, "secondaryImage")}"]`).waitFor();
      await bar(page).getByText("Gambar 2", { exact: true }).waitFor();
      expect(await (await controlShown(page, "secondaryImage")).locator(".media-slot-button").getAttribute("aria-pressed")).toBe("true");
      await frame.evaluate(PASTE, { pngs: [await base64(fx.pngs[3])] });
      await bar(page).getByText("Gambar 2 diganti.").waitFor({ timeout: 20_000 });
      const second = await until("source 2 stored", async () => (await storedSlide(sid)).content.secondaryImage);
      await until("two panels", async () => (await frame.locator(".media").getAttribute("class"))?.includes("count-2"));

      // Gambar 3: drop on its button.
      await page.keyboard.press("Escape");
      await frame.evaluate(DROP, { b64: await base64(fx.pngs[4]), target: `[data-slot="${S(sid, "tertiaryImage")}"]` });
      await bar(page).getByText("Gambar 3 diganti.").waitFor({ timeout: 20_000 });
      const third = await until("source 3 stored", async () => (await storedSlide(sid)).content.tertiaryImage);
      await until("three panels", async () => (await frame.locator(".media").getAttribute("class"))?.includes("count-3"));
      expect(await frame.locator(".ms-slot-add").count()).toBe(0);

      // Gambar 1: click its panel and paste on the page.
      await frame.locator(`[data-slot="${S(sid, "image")}"]`).click();
      await page.locator(`[data-slot-outline="${S(sid, "image")}"]`).waitFor();
      await page.evaluate(PASTE, { pngs: [await base64(fx.pngs[5])] });
      await bar(page).getByText("Gambar 1 diganti.").waitFor({ timeout: 20_000 });
      const firstImage = await until("source 1 replaced", async () => { const image = (await storedSlide(sid)).content.image; return image !== fx.assetIds[0] && image; });
      await shot(page, "designs-06-news-new-three-1440");

      await page.reload();
      frame = await previewFrame(page);
      expect(await slotsIn(frame)).toEqual([S(sid, "image"), S(sid, "secondaryImage"), S(sid, "tertiaryImage")]);
      const srcs = await frame.locator(".panel img").evaluateAll((els: HTMLImageElement[]) => els.map((el) => el.getAttribute("src")));
      expect(srcs).toEqual([await storageUrl(firstImage), await storageUrl(second), await storageUrl(third)]);
      expect(errors).toEqual([]);
    } finally {
      await ctx.close();
    }
  }, 180_000);

  test("Classic White carousel: each page's slot, the inspector follows, a custom footer, read-only thumbnails", async () => {
    const [s1, s2, s3] = fx.white.slideIds;
    const { ctx, page, errors } = await open(fx.white.outputId, 1440, 900);
    try {
      let frame = await previewFrame(page);
      // Page 1: its image and its custom footer (a placeholder until uploaded).
      expect(await slotsIn(frame)).toEqual([S(s1, "image"), `${S(s1, "footer")}:empty`]);
      // The filmstrip's thumbnails are read-only: no slots, no placeholders.
      for (const thumb of await page.locator(".carousel-thumbnail iframe").all()) {
        const html = await thumb.evaluate((el: HTMLIFrameElement) => el.getAttribute("srcdoc") || "");
        expect(html).not.toContain("data-slot");
        expect(html).not.toContain(PLACEHOLDER);
      }

      // The footer slot: click it, the footer controls are revealed; paste a footer image.
      await frame.locator(`[data-slot="${S(s1, "footer")}"]`).click();
      await page.locator(`[data-slot-outline="${S(s1, "footer")}"]`).waitFor();
      await bar(page).getByRole("button", { name: "Unggah footer" }).waitFor();
      await controlShown(page, "footer");
      await shot(page, "designs-07-white-footer-selected-1440");
      await page.evaluate(PASTE, { pngs: [await base64(fx.pngs[8])] });
      await bar(page).getByText("Gambar footer diganti.").waitFor({ timeout: 20_000 });
      const footerUrl = await until("footer stored", async () => (await storedSlide(s1)).styleOverrides?.customFooterUrl);
      expect(footerUrl).toStartWith(`/api/storage/branding/${fx.workspaceId.replace(/[^a-zA-Z0-9_-]/g, "_")}/footer`);
      expect((await storedSlide(s1)).styleOverrides.footerType).toBe("custom");
      await frame.locator(`[data-slot="${S(s1, "footer")}"]:not([data-slot-empty]) img`).waitFor();

      // Page 3 (no image): its placeholder; click → the inspector shows page 3's media control.
      await page.getByRole("button", { name: "Pilih halaman 3" }).click();
      await outline(page).waitFor({ state: "detached" });
      await until("page 3 shown", async () => (await slotsIn(frame))[0] === `${S(s3, "image")}:empty`);
      expect(await frame.locator(".ms-slot-ph").innerText()).toBe(PLACEHOLDER);
      await frame.locator(`[data-slot="${S(s3, "image")}"]`).click();
      await page.locator(`[data-slot-outline="${S(s3, "image")}"]`).waitFor();
      await page.getByRole("heading", { name: "Media halaman 3" }).waitFor();
      expect(await (await controlShown(page, "image")).locator(".media-slot-button").getAttribute("aria-pressed")).toBe("true");
      await shot(page, "designs-08-white-page3-selected-1440");
      await frame.evaluate(PASTE, { pngs: [await base64(fx.pngs[6])] });
      await bar(page).getByText("Gambar utama diganti.").waitFor({ timeout: 20_000 });
      const page3 = await until("page 3 stored", async () => (await storedSlide(s3)).content.image);

      // Page 2: another page's slot; the other pages keep their images.
      await page.getByRole("button", { name: "Pilih halaman 2" }).click();
      await outline(page).waitFor({ state: "detached" });
      await until("page 2 shown", async () => (await slotsIn(frame))[0] === S(s2, "image"));
      await frame.locator(`[data-slot="${S(s2, "image")}"]`).click();
      await page.getByRole("heading", { name: "Media halaman 2" }).waitFor();
      await frame.evaluate(DROP, { b64: await base64(fx.pngs[7]), target: `[data-slot="${S(s2, "image")}"]` });
      await bar(page).getByText("Gambar utama diganti.").waitFor({ timeout: 20_000 });
      const page2 = await until("page 2 stored", async () => { const image = (await storedSlide(s2)).content.image; return image !== fx.assetIds[1] && image; });
      expect((await storedSlide(s1)).content.image).toBe(fx.assetIds[0]);
      expect((await storedSlide(s3)).content.image).toBe(page3);
      await shot(page, "designs-09-white-page2-dropped-1440");

      // The Template tab: a click on a slot goes back to the page's media.
      await openTask(page, "Template");
      await page.getByRole("heading", { name: "Template carousel" }).waitFor();
      await frame.locator(`[data-slot="${S(s2, "image")}"]`).click();
      await page.getByRole("heading", { name: "Media halaman 2" }).waitFor();

      await page.reload();
      await page.getByRole("button", { name: "Pilih halaman 2" }).click();
      frame = await previewFrame(page);
      await until("page 2 after reload", async () => (await frame.locator(`[data-slot="${S(s2, "image")}"] img`).getAttribute("src")) === await storageUrl(page2));
      expect(errors).toEqual([]);
    } finally {
      await ctx.close();
    }
  }, 180_000);

  test("at 375 px, a tap selects the slot, opens Media & Gaya and offers the picker", async () => {
    const [, , s3] = fx.white.slideIds;
    const { ctx, page, errors } = await open(fx.white.outputId, 375, 812, { touch: true });
    try {
      await page.getByRole("button", { name: "Pilih halaman 3" }).click();
      const frame = await previewFrame(page);
      await until("page 3 shown", async () => (await slotsIn(frame))[0].startsWith(S(s3, "image")));
      await page.getByRole("tab", { name: "Teks" }).click();
      await frame.locator(`[data-slot="${S(s3, "image")}"]`).tap();
      await page.locator(`[data-slot-outline="${S(s3, "image")}"]`).waitFor();
      await bar(page).getByText("Gambar utama", { exact: true }).waitFor();
      await until("Media & Gaya tab", async () => (await page.getByRole("tab", { name: "Media & Gaya" }).getAttribute("aria-selected")) === "true");
      await page.locator(".carousel-media-controls [data-slot-control='image'] .media-slot-button[aria-pressed='true']").waitFor();
      const pick = bar(page).getByRole("button", { name: "Pilih gambar" });
      expect((await pick.boundingBox()).height).toBeGreaterThanOrEqual(44);
      expect(await page.evaluate(() => document.documentElement.scrollWidth <= window.innerWidth)).toBe(true);
      await shot(page, "designs-10-white-tap-375");
      await pick.tap();
      await page.getByRole("dialog").getByText("Pilih gambar untuk halaman 3").waitFor();
      await shot(page, "designs-11-white-picker-375");
      expect(errors).toEqual([]);
    } finally {
      await ctx.close();
    }
  }, 90_000);

  test("easy mode: Single Image and News New", async () => {
    const sid = fx.single.slideIds[0];
    const nid = fx.news.slideIds[0];
    let { ctx, page, errors } = await open(fx.single.outputId, 1440, 900, { easy: true });
    try {
      let frame = await previewFrame(page, ".easy-preview");
      const before = (await storedSlide(sid)).content.image;
      await frame.locator(`[data-slot="${S(sid, "image")}"]`).click();
      await page.locator(`[data-slot-outline="${S(sid, "image")}"]`).waitFor();
      await page.locator(".easy-field.is-slot[data-slot-control='image']").waitFor();
      await frame.evaluate(PASTE, { pngs: [await base64(fx.pngs[1])] });
      await bar(page).getByText("Gambar utama diganti.").waitFor({ timeout: 20_000 });
      const image = await until("easy image stored", async () => { const value = (await storedSlide(sid)).content.image; return value !== before && value; });
      // The image field's thumbnail of the pasted image is the pressed one.
      await page.locator(`.easy-thumb[aria-pressed="true"] img[src="${await storageUrl(image)}"]`).waitFor();
      // The page's own update keeps the selection.
      expect(await page.locator(`[data-slot-outline="${S(sid, "image")}"]`).count()).toBe(1);
      await shot(page, "designs-12-easy-single-1440");
      expect(errors).toEqual([]);
      await ctx.close();

      ({ ctx, page, errors } = await open(fx.news.outputId, 375, 812, { easy: true, touch: true }));
      frame = await previewFrame(page, ".easy-preview");
      const third = (await storedSlide(nid)).content.tertiaryImage;
      // Easy mode on a phone: the third source's panel, tapped, then a file through the bar's picker.
      await frame.locator(`[data-slot="${S(nid, "tertiaryImage")}"]`).tap();
      await page.locator(`[data-slot-outline="${S(nid, "tertiaryImage")}"]`).waitFor();
      const pick = bar(page).getByRole("button", { name: "Pilih gambar" });
      expect((await pick.boundingBox()).height).toBeGreaterThanOrEqual(44);
      const chooser = page.waitForEvent("filechooser");
      await pick.tap();
      await (await chooser).setFiles(fx.pngs[7]);
      await bar(page).getByText("Gambar 3 diganti.").waitFor({ timeout: 20_000 });
      await until("easy source 3 stored", async () => { const value = (await storedSlide(nid)).content.tertiaryImage; return value !== third && value; });
      expect(await page.evaluate(() => document.documentElement.scrollWidth <= window.innerWidth)).toBe(true);
      await shot(page, "designs-13-easy-news-new-375");
      expect(errors).toEqual([]);
    } finally {
      await ctx.close();
    }
  }, 120_000);
});
