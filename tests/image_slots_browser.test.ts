import { afterAll, beforeAll, describe, expect, test } from "bun:test";
import { createRequire } from "node:module";
import fs from "node:fs/promises";
import os from "node:os";
import path from "node:path";
import { dbTestsAllowed, isDisposableDatabase } from "./helpers/db-guard";
import { installTaskReveal } from "./helpers/studio-tasks";

/**
 * Image slots in the real Ranking List editor (click to select, Ctrl+V paste, drop), against a
 * running server on the preview database:
 *   RUN_IMAGE_SLOTS_E2E=1 IMAGE_SLOTS_E2E_URL=http://127.0.0.1:3182 [IMAGE_SLOTS_EVIDENCE_DIR=<dir>] \
 *     bun --env-file=.env.preview test tests/image_slots_browser.test.ts
 * Seeds a disposable workspace (Ranking List enabled, an editor, a content with four images and a
 * Ranking List output) and removes it, its uploads and its branding files afterwards. Pastes are
 * synthetic ClipboardEvents with a DataTransfer file (in the preview frame, or on the page).
 */
const allowed = dbTestsAllowed("RUN_IMAGE_SLOTS_E2E");
const BASE = (process.env.IMAGE_SLOTS_E2E_URL || "http://127.0.0.1:3182").replace(/\/$/, "");
const SHOTS = process.env.IMAGE_SLOTS_EVIDENCE_DIR || path.join(os.tmpdir(), "image-slots-evidence");
const ID = "tmpl_ranking_list_images";
const { chromium } = createRequire(new URL("../apps/web/package.json", import.meta.url))("playwright");

const token = `${Date.now().toString(36)}${Math.random().toString(36).slice(2, 5)}`;
let mods: Record<string, any> = {};
let browser: any;
let tmp = "";
const fx = { workspaceId: "", userId: "", session: "", contentId: "", outputId: "", slideId: "", assetIds: [] as string[], storageKeys: [] as string[], pngs: [] as string[] };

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
async function storedRows(): Promise<any[]> {
  const { db, schema } = mods.db;
  const { eq } = mods.drizzle;
  const [slide] = await db.select().from(schema.carouselSlides).where(eq(schema.carouselSlides.id, fx.slideId));
  return slide?.content?.rows || [];
}
async function assetCount(): Promise<number> {
  const { db, schema } = mods.db;
  const { eq } = mods.drizzle;
  return (await db.select({ id: schema.mediaAssets.id }).from(schema.mediaAssets).where(eq(schema.mediaAssets.contentId, fx.contentId))).length;
}
async function open(width: number, height: number, options: { easy?: boolean; touch?: boolean } = {}) {
  const ctx = await browser.newContext({ viewport: { width, height }, ...(options.touch ? { hasTouch: true, isMobile: true } : {}) });
  await ctx.addCookies([
    { name: "mokusocial_session", value: fx.session, url: BASE },
    { name: "mokusocial_workspace", value: fx.workspaceId, url: BASE },
    ...(options.easy ? [{ name: "mokusocial_editor_mode", value: `${fx.userId}:easy`, url: BASE }] : []),
  ]);
  const page = await ctx.newPage();
  // Controls sit in rail tasks (Judul, Baris, Gambar…): a control in another task opens that task first.
  installTaskReveal(page);
  const errors: string[] = [];
  page.on("pageerror", (error: Error) => errors.push(error.message));
  const uploads: string[] = [];
  page.on("request", (request: any) => { if (request.method() === "POST" && /\/assets$|\/api\/branding\/upload$/.test(request.url())) uploads.push(request.url()); });
  await page.goto(`${BASE}/content/${fx.contentId}?output=${fx.outputId}`);
  return { ctx, page, errors, uploads };
}
/** The main preview's sandboxed frame, once its layout is done. */
async function previewFrame(page: any, selector = ".carousel-preview") {
  const handle = await page.locator(`${selector} iframe.editorial-preview-frame`).first().elementHandle();
  const frame = await handle.contentFrame();
  await frame.waitForFunction(() => document.body.dataset.layoutReady === "true");
  return frame;
}
const base64 = async (file: string) => (await fs.readFile(file)).toString("base64");
/** A synthetic paste: `files` as base64 PNGs and/or `text`, dispatched on `target` (selector) or the document. */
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

describe.skipIf(!allowed)("Image slots in the Ranking List editor (browser)", () => {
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
    tmp = await fs.mkdtemp(path.join(os.tmpdir(), "image-slots-e2e-"));

    const workspace = await mods.admin.createWorkspace({ name: `Slot Test ${token}`, slug: `slot-test-${token}` });
    fx.workspaceId = workspace.id;
    const [first] = await db.select({ brand: schema.workspaces.brand }).from(schema.workspaces).orderBy(asc(schema.workspaces.createdAt)).limit(1);
    if (first?.brand) await db.update(schema.workspaces).set({ brand: first.brand }).where(eq(schema.workspaces.id, workspace.id));
    await db.insert(schema.workspaceTemplates).values({ workspaceId: workspace.id, templateId: ID, defaultConfig: {}, isEnabled: true, sort: 20 });
    fx.userId = `usr_slot_${token}`;
    await db.insert(schema.users).values({ id: fx.userId, email: `${fx.userId}@example.test`, username: fx.userId, name: "Editor Slot", role: "editor" });
    await mods.admin.setMember(workspace.id, fx.userId, "admin");
    fx.session = mods.auth.createSessionToken({ id: fx.userId, username: fx.userId, name: "Editor Slot", email: `${fx.userId}@example.test`, role: "editor", sessionVersion: 1 }, 0.1);

    const { content } = await mods.engine.contentEngine.createContent({ workspaceId: workspace.id, sourceType: "upload", sourceKey: `upload:slots-${token}`, title: "Rating minggu ini", context: "Rating.", createdBy: fx.userId, enqueueProcessing: false });
    fx.contentId = content.id;
    for (const [i, color] of ["0x2E4A6B", "0x4B2E5E", "0x1E5B3A", "0x6B2E2E"].entries()) {
      const file = path.join(tmp, `still-${i}.png`);
      await run(["ffmpeg", "-y", "-v", "error", "-f", "lavfi", "-i", `color=c=${color}:s=960x540`, "-frames:v", "1", file]);
      const key = mods.storage.StoragePath.sourceMedia(content.id, `still-${i}-${token}.png`);
      await storage.putFile(key, file, "image/png");
      fx.storageKeys.push(key);
      const id = `ast_slot_${i}_${token}`;
      await db.insert(schema.mediaAssets).values({ id, contentId: content.id, role: "source", type: "image", mimeType: "image/png", storageKey: key, originalFilename: `still-${i + 1}.png`, width: 960, height: 540, metadata: { sourceOrder: i } });
      fx.assetIds.push(id);
    }
    const output = await mods.engine.contentEngine.createOutput(mods.plan.buildImageOutputInput({ contentId: content.id, imageMode: "single", imageTemplateId: ID, sourceAssetIds: fx.assetIds, title: content.title, summary: "" }));
    fx.outputId = output.id;
    await db.update(schema.contents).set({ contentStatus: "editing" }).where(eq(schema.contents.id, content.id));
    const [slide] = await db.select({ id: schema.carouselSlides.id }).from(schema.carouselSlides).where(eq(schema.carouselSlides.outputId, output.id));
    fx.slideId = slide.id;
    // Clipboard images: distinct colours (uploads of the same bytes reuse one asset), and a transparent logo.
    for (const [i, color] of ["0xE0A030", "0x30A0E0", "0xA030E0", "0x30E0A0", "0xE03070"].entries()) {
      const file = path.join(tmp, `paste-${i}.png`);
      await run(["ffmpeg", "-y", "-v", "error", "-f", "lavfi", "-i", `color=c=${color}:s=640x360,drawbox=x=40:y=40:w=200:h=120:color=white@0.8:t=fill`, "-frames:v", "1", file]);
      fx.pngs.push(file);
    }
    const logo = path.join(tmp, "logo.png");
    await run(["ffmpeg", "-y", "-v", "error", "-f", "lavfi", "-i", "color=c=black@0.0:s=600x200,format=rgba,geq=r=255:g=220:b=40:a='if(between(X,30,570)*between(Y,50,150),255,0)'", "-frames:v", "1", logo]);
    fx.pngs.push(logo);
    browser = await chromium.launch({ headless: true });
  }, 60_000);

  afterAll(async () => {
    await browser?.close();
    if (!mods.db) return;
    const { db, schema } = mods.db;
    const { eq } = mods.drizzle;
    const storage = mods.storage.getStorageProvider();
    const assets = fx.contentId ? await db.select().from(schema.mediaAssets).where(eq(schema.mediaAssets.contentId, fx.contentId)).catch(() => []) : [];
    for (const asset of assets) fx.storageKeys.push(asset.storageKey);
    if (fx.workspaceId) {
      const rows = fx.slideId ? await storedRows().catch(() => []) : [];
      for (const row of rows) if (typeof row.titleLogo === "string" && row.titleLogo.startsWith("/api/storage/branding/")) fx.storageKeys.push(row.titleLogo.slice("/api/storage/".length));
      await mods.admin.deleteWorkspace(fx.workspaceId, "cleanup");
      await db.delete(schema.auditLogs).where(eq(schema.auditLogs.entityId, fx.workspaceId)).catch(() => undefined);
      if (fx.contentId) await db.delete(schema.auditLogs).where(eq(schema.auditLogs.entityId, fx.contentId)).catch(() => undefined);
      if (fx.outputId) await db.delete(schema.auditLogs).where(eq(schema.auditLogs.entityId, fx.outputId)).catch(() => undefined);
    }
    if (fx.userId) await db.delete(schema.users).where(eq(schema.users.id, fx.userId)).catch(() => undefined);
    for (const key of fx.storageKeys) await storage.delete(key).catch(() => undefined);
    await fs.rm(path.join(process.env.STORAGE_LOCAL_DIR || "/nonexistent", "branding", fx.workspaceId.replace(/[^a-zA-Z0-9_-]/g, "_")), { recursive: true, force: true }).catch(() => undefined);
    await fs.rm(tmp, { recursive: true, force: true }).catch(() => undefined);
  }, 60_000);

  test("click a still, paste a PNG, a logo, no image, typing, Escape, drop, keyboard, reload", async () => {
    const { ctx, page, errors, uploads } = await open(1440, 900);
    try {
      // The editor is up once its tasks are (rail on desktop, bottom bar on phones).
      await page.locator('.studio-rail [data-task-id="baris"], .studio-bottombar').first().waitFor();
      let frame = await previewFrame(page);
      // Every row's still is a slot; no placeholder while all rows have images.
      expect(await frame.locator("[data-slot]").evaluateAll((els: Element[]) => els.map((el) => el.getAttribute("data-slot")))).toEqual(["rows.0.still", "rows.1.still", "rows.2.still", "rows.3.still"]);
      expect(await frame.locator(".ms-slot-ph").count()).toBe(0);
      await bar(page).getByText("Klik gambar di preview untuk menggantinya, atau tempel dengan Ctrl+V.").waitFor();

      // 1. Click row 2's still in the preview: outline over it, its row highlighted and opened.
      await frame.locator('[data-slot="rows.1.still"]').click({ position: { x: 150, y: 20 } });
      await outline(page).and(page.locator('[data-slot-outline="rows.1.still"]')).waitFor();
      const row2 = page.locator('.rk-row[data-row-index="1"]');
      await until("row 2 highlighted", async () => (await row2.getAttribute("class"))?.includes("is-slot"));
      expect(await row2.locator(".rk-row__summary").getAttribute("aria-expanded")).toBe("true");
      await bar(page).getByText("Gambar baris 2", { exact: true }).waitFor();
      // The outline sits on the slot: compare with the slot's box in the frame, scaled to the page
      // (after the outline's short move transition and the panel's smooth scroll).
      await Bun.sleep(600);
      expect(await page.evaluate(() => window.scrollY)).toBe(0);
      const frameBox = await page.locator(".carousel-preview iframe.editorial-preview-frame").boundingBox();
      const slotBox = await frame.locator('[data-slot="rows.1.still"]').evaluate((el: Element) => { const r = el.getBoundingClientRect(); return { x: r.left, y: r.top, w: r.width, h: r.height, vw: innerWidth }; });
      const outlineBox = await outline(page).boundingBox();
      const k = frameBox.width / slotBox.vw;
      expect(Math.abs(outlineBox.x - (frameBox.x + slotBox.x * k))).toBeLessThan(1.5);
      expect(Math.abs(outlineBox.y - (frameBox.y + slotBox.y * k))).toBeLessThan(1.5);
      expect(Math.abs(outlineBox.width - slotBox.w * k)).toBeLessThan(1.5);
      await shot(page, "slots-01-selected-1440");

      // 2. Ctrl+V in the frame (the click gave it focus): uploaded to the content, row 2 shows it.
      const before = (await storedRows())[1].image;
      const assetsBefore = await assetCount();
      await frame.evaluate(PASTE, { pngs: [await base64(fx.pngs[0])] });
      await bar(page).getByText("Gambar baris 2 diganti.").waitFor({ timeout: 20_000 });
      const pasted = await until("row 2 stored", async () => { const image = (await storedRows())[1].image; return image !== before && image; });
      expect(await assetCount()).toBe(assetsBefore + 1);
      expect(pasted).toMatch(/^ast_editor_/);
      await until("preview shows the new still", async () => (await frame.locator('[data-slot="rows.1.still"] img.rl-img').first().getAttribute("src"))?.includes("/api/storage/"));
      await shot(page, "slots-02-pasted-1440");

      // 3. Paste with no image (a URL as text): the message, no upload.
      const uploadsBefore = uploads.length;
      await frame.evaluate(PASTE, { pngs: [], text: "https://example.com/gambar.png" });
      await page.getByRole("alert").filter({ hasText: "Clipboard tidak berisi gambar." }).waitFor();
      await shot(page, "slots-03-no-image-1440");

      // 4. Paste while typing in a text field: the browser's paste, no upload.
      const title = page.getByRole("textbox", { name: "Judul baris 2" });
      await title.focus();
      await page.evaluate(PASTE, { pngs: [await base64(fx.pngs[1])], target: "input[aria-label='Judul baris 2']" });
      await Bun.sleep(800);
      expect(uploads.length).toBe(uploadsBefore);
      expect(await page.getByRole("alert").filter({ hasText: "Clipboard tidak berisi gambar." }).count()).toBe(1);

      // 5. Escape deselects (focus in the page, then in the frame).
      await page.keyboard.press("Escape");
      await outline(page).waitFor({ state: "detached" });
      expect(await row2.getAttribute("class")).not.toContain("is-slot");
      await frame.locator('[data-slot="rows.0.still"]').click({ position: { x: 150, y: 20 } });
      await page.locator('[data-slot-outline="rows.0.still"]').waitFor();
      await page.keyboard.press("Escape");
      await outline(page).waitFor({ state: "detached" });
      // ...and so does a click elsewhere on the page.
      await frame.locator('[data-slot="rows.0.still"]').click({ position: { x: 150, y: 20 } });
      await page.locator('[data-slot-outline="rows.0.still"]').waitFor();
      await page.getByRole("heading", { name: "Nilai di kanan" }).click();
      await outline(page).waitFor({ state: "detached" });
      // A click on the canvas outside any slot too.
      await frame.locator('[data-slot="rows.0.still"]').click({ position: { x: 150, y: 20 } });
      await page.locator('[data-slot-outline="rows.0.still"]').waitFor();
      await frame.locator(".rl-title").click();
      await outline(page).waitFor({ state: "detached" });

      // 6. A logo title: an empty logo slot with its placeholder; select it, paste on the page.
      await page.locator('.rk-row[data-row-index="2"] .rk-row__summary').click();
      await page.locator('.rk-row[data-row-index="2"]').getByRole("button", { name: "Logo PNG" }).click();
      await frame.locator('[data-slot="rows.2.logo"][data-slot-empty] .ms-slot-ph').waitFor();
      expect(await frame.locator(".ms-slot-ph").first().innerText()).toBe("Klik atau Ctrl+V untuk menempel gambar");
      await shot(page, "slots-04-logo-placeholder-1440");
      await frame.locator('[data-slot="rows.2.logo"]').click();
      await page.locator('[data-slot-outline="rows.2.logo"]').waitFor();
      await bar(page).getByText("Logo baris 3", { exact: true }).waitFor();
      await page.evaluate(PASTE, { pngs: [await base64(fx.pngs[5])] });
      await bar(page).getByText("Logo baris 3 diganti.").waitFor({ timeout: 20_000 });
      const logo = await until("logo stored", async () => (await storedRows())[2].titleLogo);
      expect(logo).toStartWith(`/api/storage/branding/${fx.workspaceId.replace(/[^a-zA-Z0-9_-]/g, "_")}/ranking-logo_`);
      expect((await storedRows())[2].titleMode).toBe("logo");
      await frame.locator('[data-slot="rows.2.logo"]:not([data-slot-empty]) img').waitFor();
      await shot(page, "slots-05-logo-pasted-1440");

      // 7. Nothing selected and exactly one empty still: the paste fills it. Two empty: a hint.
      await page.keyboard.press("Escape");
      await page.locator('.rk-row[data-row-index="3"] .rk-row__summary').click();
      await page.locator('.rk-row[data-row-index="3"]').getByRole("button", { name: "Tanpa gambar" }).click();
      await frame.locator('[data-slot="rows.3.still"][data-slot-empty] .ms-slot-ph').waitFor();
      await shot(page, "slots-06-still-placeholder-1440");
      await page.locator('.rk-row[data-row-index="0"] .rk-row__summary').click();
      await page.locator('.rk-row[data-row-index="0"]').getByRole("button", { name: "Tanpa gambar" }).click();
      await frame.locator('[data-slot="rows.0.still"][data-slot-empty]').waitFor();
      await page.keyboard.press("Escape");
      await page.evaluate(PASTE, { pngs: [await base64(fx.pngs[2])] });
      await bar(page).getByText("Klik kotak gambar di preview dulu, lalu tempel lagi.").waitFor();
      // 8. Drop a file on row 1's still (in the frame).
      await frame.evaluate(DROP, { b64: await base64(fx.pngs[2]), target: '[data-slot="rows.0.still"]' });
      await bar(page).getByText("Gambar baris 1 diganti.").waitFor({ timeout: 20_000 });
      await until("row 1 stored", async () => (await storedRows())[0].image);
      await page.keyboard.press("Escape");
      await frame.locator('[data-slot="rows.0.still"]:not([data-slot-empty])').waitFor();
      await page.evaluate(PASTE, { pngs: [await base64(fx.pngs[3])] });
      await bar(page).getByText("Gambar baris 4 diganti.").waitFor({ timeout: 20_000 });
      const row4 = await until("row 4 stored", async () => (await storedRows())[3].image);

      // 9. Keyboard: Tab to a row's image button, Enter selects the slot and opens the picker;
      // Escape closes the picker and keeps the slot; Ctrl+V fills it.
      await page.keyboard.press("Escape");
      await page.getByRole("button", { name: "Hapus baris 1" }).focus();
      await page.keyboard.press("Shift+Tab");
      await page.keyboard.press("Shift+Tab");
      await page.keyboard.press("Shift+Tab");
      expect(await page.evaluate(() => document.activeElement?.getAttribute("aria-label"))).toBe("Pilih gambar baris 1");
      await page.keyboard.press("Enter");
      await page.getByRole("dialog").getByText("atau salin gambar lalu tekan Ctrl+V").waitFor();
      await page.locator('[data-slot-outline="rows.0.still"]').waitFor();
      expect(await page.getByRole("button", { name: "Pilih gambar baris 1" }).getAttribute("aria-pressed")).toBe("true");
      await page.keyboard.press("Escape");
      await page.getByRole("dialog").waitFor({ state: "hidden" });
      await page.locator('[data-slot-outline="rows.0.still"]').waitFor();
      const row1Before = (await storedRows())[0].image;
      await page.evaluate(PASTE, { pngs: [await base64(fx.pngs[4])] });
      await bar(page).getByText("Gambar baris 1 diganti.").waitFor({ timeout: 20_000 });
      const row1 = await until("row 1 replaced", async () => { const image = (await storedRows())[0].image; return image !== row1Before && image; });

      // 10. After a reload the rows show the pasted images.
      await page.reload();
      // The editor is up once its tasks are (rail on desktop, bottom bar on phones).
      await page.locator('.studio-rail [data-task-id="baris"], .studio-bottombar').first().waitFor();
      frame = await previewFrame(page);
      const thumb = async (n: number) => page.getByRole("button", { name: `Pilih gambar baris ${n}` }).locator("img").getAttribute("src");
      const storageKeyOf = async (id: string) => {
        const { db, schema } = mods.db;
        const { eq } = mods.drizzle;
        const [asset] = await db.select({ key: schema.mediaAssets.storageKey }).from(schema.mediaAssets).where(eq(schema.mediaAssets.id, id));
        return `/api/storage/${asset.key}`;
      };
      expect(await thumb(1)).toBe(await storageKeyOf(row1));
      expect(await thumb(2)).toBe(await storageKeyOf(pasted));
      expect(await thumb(4)).toBe(await storageKeyOf(row4));
      expect(await frame.locator('[data-slot="rows.2.logo"] img').getAttribute("src")).toBe(logo);
      expect(await frame.locator(".ms-slot-ph").count()).toBe(0);
      await shot(page, "slots-07-after-reload-1440");
      expect(errors).toEqual([]);
    } finally {
      await ctx.close();
    }
  }, 180_000);

  test("at 375 px, a tap selects a slot and the bar offers the picker", async () => {
    const { ctx, page, errors } = await open(375, 812, { touch: true });
    try {
      // The editor is up once its tasks are (rail on desktop, bottom bar on phones).
      await page.locator('.studio-bottombar').waitFor();
      const frame = await previewFrame(page);
      await frame.locator('[data-slot="rows.1.still"]').tap({ position: { x: 60, y: 10 } });
      await page.locator('[data-slot-outline="rows.1.still"]').waitFor();
      await bar(page).getByText("Gambar baris 2", { exact: true }).waitFor();
      await until("row 2 highlighted", async () => (await page.locator('.rk-row[data-row-index="1"]').getAttribute("class"))?.includes("is-slot"));
      const pick = bar(page).getByRole("button", { name: "Pilih gambar" });
      const size = await pick.boundingBox();
      expect(size.height).toBeGreaterThanOrEqual(44);
      expect(await page.evaluate(() => document.documentElement.scrollWidth <= window.innerWidth)).toBe(true);
      await shot(page, "slots-08-tap-375");
      // The tap on the picture opened the picker already.
      await page.getByRole("dialog").getByText("Gambar untuk baris 2").waitFor();
      await shot(page, "slots-09-picker-375");
      expect(errors).toEqual([]);
    } finally {
      await ctx.close();
    }
  }, 90_000);

  test("easy mode: click a still and paste", async () => {
    const { ctx, page, errors } = await open(1440, 900, { easy: true });
    try {
      // One editor for everyone now: the cookie of the old easy mode changes nothing.
      const frame = await previewFrame(page);
      const before = (await storedRows())[2].image;
      await frame.locator('[data-slot="rows.2.still"]').click({ position: { x: 150, y: 20 } });
      await page.locator('[data-slot-outline="rows.2.still"]').waitFor();
      await until("row 3 highlighted", async () => (await page.locator('.rk-row[data-row-index="2"]').getAttribute("class"))?.includes("is-slot"));
      await frame.evaluate(PASTE, { pngs: [await base64(fx.pngs[1])] });
      await bar(page).getByText("Gambar baris 3 diganti.").waitFor({ timeout: 20_000 });
      // Easy mode saves after a short pause.
      await until("row 3 stored", async () => { const image = (await storedRows())[2].image; return image !== before && image; });
      // The row's update (a new slide object) keeps the selection.
      await Bun.sleep(300);
      expect(await page.locator('[data-slot-outline="rows.2.still"]').count()).toBe(1);
      await shot(page, "slots-10-easy-1440");
      expect(errors).toEqual([]);
    } finally {
      await ctx.close();
    }
  }, 90_000);
});
