import { afterAll, beforeAll, describe, expect, test } from "bun:test";
import { createRequire } from "node:module";
import fs from "node:fs/promises";
import os from "node:os";
import path from "node:path";
import { dbTestsAllowed, isDisposableDatabase } from "./helpers/db-guard";
import { installTaskReveal, openTask } from "./helpers/studio-tasks";

/**
 * Ranking List in the real editor, against a running server on the preview database:
 *   RUN_RANKING_E2E=1 RANKING_E2E_URL=http://127.0.0.1:3181 [RANKING_EVIDENCE_DIR=<dir>] \
 *     bun --env-file=.env.preview test tests/ranking_list_browser.test.ts
 * Seeds a disposable workspace (Ranking List enabled, the first workspace's brand, an editor, a
 * content with four images and a Ranking List output seeded from them) and removes it afterwards.
 * Builds a four-row list: titles, a title logo upload, pills, reorder, add and remove a row with
 * the image picker, value types and sorting, the 9:16 format, the overflow message; checks that
 * it all persisted after a reload, renders it in the browser, then edits it in easy mode.
 * Screenshots at 1440 and 375 go to RANKING_EVIDENCE_DIR.
 */
const allowed = dbTestsAllowed("RUN_RANKING_E2E");
const BASE = (process.env.RANKING_E2E_URL || "http://127.0.0.1:3181").replace(/\/$/, "");
const SHOTS = process.env.RANKING_EVIDENCE_DIR || path.join(os.tmpdir(), "ranking-evidence");
const ID = "tmpl_ranking_list_images";
const { chromium } = createRequire(new URL("../apps/web/package.json", import.meta.url))("playwright");

const token = `${Date.now().toString(36)}${Math.random().toString(36).slice(2, 5)}`;
let mods: Record<string, any> = {};
let browser: any;
let tmp = "";
const fx: { workspaceId: string; userId: string; session: string; contentId: string; outputId: string; slideId: string; assetIds: string[]; logoPath: string; storageKeys: string[] } = { workspaceId: "", userId: "", session: "", contentId: "", outputId: "", slideId: "", assetIds: [], logoPath: "", storageKeys: [] };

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
async function storedContent() {
  const { db, schema } = mods.db;
  const { eq } = mods.drizzle;
  const [slide] = await db.select().from(schema.carouselSlides).where(eq(schema.carouselSlides.id, fx.slideId));
  return slide;
}
async function open(width: number, height: number, easy = false) {
  const ctx = await browser.newContext({ viewport: { width, height } });
  await ctx.addCookies([
    { name: "ngomten_session", value: fx.session, url: BASE },
    { name: "ngomten_workspace", value: fx.workspaceId, url: BASE },
    ...(easy ? [{ name: "ngomten_editor_mode", value: `${fx.userId}:easy`, url: BASE }] : []),
  ]);
  const page = await ctx.newPage();
  // Controls sit in rail tasks (Judul, Baris, Gambar…): a control in another task opens that task first.
  installTaskReveal(page);
  const errors: string[] = [];
  page.on("pageerror", (error: Error) => errors.push(error.message));
  await page.goto(`${BASE}/content/${fx.contentId}?output=${fx.outputId}`);
  return { ctx, page, errors };
}
/** The preview document (sandboxed srcdoc frame) of the main canvas. */
const previewFrame = async (page: any, selector = ".carousel-preview") => {
  const handle = await page.locator(`${selector} iframe.editorial-preview-frame`).first().elementHandle();
  const frame = await handle.contentFrame();
  await frame.waitForFunction(() => document.body.dataset.layoutReady === "true");
  return frame;
};
const previewRows = async (page: any, selector?: string) => (await previewFrame(page, selector)).evaluate(() => Array.from(document.querySelectorAll(".rl-row")).map((row) => ({
  title: (row.querySelector(".rl-name") as HTMLElement | null)?.innerText.trim() || (row.querySelector(".rl-name--logo img") ? "[logo]" : ""),
  value: (row.querySelector(".rl-value") as HTMLElement | null)?.innerText.trim() || "",
  pill: Array.from(row.querySelectorAll(".rl-pill span")).map((span) => (span as HTMLElement).innerText.trim()).join("|"),
  image: Boolean(row.querySelector(".rl-img")),
})));
const shot = (page: any, name: string) => page.screenshot({ path: path.join(SHOTS, `${name}.png`) });

describe.skipIf(!allowed)("Ranking List editor (browser)", () => {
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
    tmp = await fs.mkdtemp(path.join(os.tmpdir(), "ranking-e2e-"));

    const workspace = await mods.admin.createWorkspace({ name: `Ranking Test ${token}`, slug: `ranking-test-${token}` });
    fx.workspaceId = workspace.id;
    const [first] = await db.select({ brand: schema.workspaces.brand }).from(schema.workspaces).orderBy(asc(schema.workspaces.createdAt)).limit(1);
    if (first?.brand) await db.update(schema.workspaces).set({ brand: first.brand }).where(eq(schema.workspaces.id, workspace.id));
    await db.insert(schema.workspaceTemplates).values({ workspaceId: workspace.id, templateId: ID, defaultConfig: {}, isEnabled: true, sort: 20 });
    fx.userId = `usr_rank_${token}`;
    await db.insert(schema.users).values({ id: fx.userId, email: `${fx.userId}@example.test`, username: fx.userId, name: "Editor Ranking", role: "editor" });
    await mods.admin.setMember(workspace.id, fx.userId, "admin");
    fx.session = mods.auth.createSessionToken({ id: fx.userId, username: fx.userId, name: "Editor Ranking", email: `${fx.userId}@example.test`, role: "editor", sessionVersion: 1 }, 0.1);

    const { content } = await mods.engine.contentEngine.createContent({ workspaceId: workspace.id, sourceType: "upload", sourceKey: `upload:ranking-${token}`, title: "Rating anime minggu ini", context: "Rating mingguan.", createdBy: fx.userId, enqueueProcessing: false });
    fx.contentId = content.id;
    const colors = ["0x2E4A6B", "0x4B2E5E", "0x1E5B3A", "0x6B2E2E"];
    for (const [i, color] of colors.entries()) {
      const file = path.join(tmp, `still-${i}.png`);
      await run(["ffmpeg", "-y", "-v", "error", "-f", "lavfi", "-i", `color=c=${color}:s=960x540,drawbox=x=520:y=120:w=260:h=260:color=white@0.6:t=fill`, "-frames:v", "1", file]);
      const key = mods.storage.StoragePath.sourceMedia(content.id, `still-${i}-${token}.png`);
      await storage.putFile(key, file, "image/png");
      fx.storageKeys.push(key);
      const id = `ast_rank_${i}_${token}`;
      await db.insert(schema.mediaAssets).values({ id, contentId: content.id, role: "source", type: "image", mimeType: "image/png", storageKey: key, originalFilename: `still-${i + 1}.png`, width: 960, height: 540, metadata: { sourceOrder: i } });
      fx.assetIds.push(id);
    }
    const output = await mods.engine.contentEngine.createOutput(mods.plan.buildImageOutputInput({ contentId: content.id, imageMode: "single", imageTemplateId: ID, sourceAssetIds: fx.assetIds, title: content.title, summary: "" }));
    fx.outputId = output.id;
    await db.update(schema.contents).set({ contentStatus: "editing" }).where(eq(schema.contents.id, content.id));
    const [slide] = await db.select({ id: schema.carouselSlides.id }).from(schema.carouselSlides).where(eq(schema.carouselSlides.outputId, output.id));
    fx.slideId = slide.id;
    fx.logoPath = path.join(tmp, "title-logo.png");
    await run(["ffmpeg", "-y", "-v", "error", "-f", "lavfi", "-i", "color=c=black@0.0:s=600x200,format=rgba,geq=r=255:g=255:b=255:a='if(between(X,30,570)*between(Y,50,150),255,0)'", "-frames:v", "1", fx.logoPath]);
    browser = await chromium.launch({ headless: true });
  }, 60_000);

  afterAll(async () => {
    await browser?.close();
    if (!mods.db) return;
    const { db, schema } = mods.db;
    const { eq, like } = mods.drizzle;
    const storage = mods.storage.getStorageProvider();
    // Render PNGs and the title logo upload (branding/<workspace>/...) go with the workspace.
    const assets = fx.contentId ? await db.select().from(schema.mediaAssets).where(eq(schema.mediaAssets.contentId, fx.contentId)).catch(() => []) : [];
    for (const asset of assets) fx.storageKeys.push(asset.storageKey);
    if (fx.workspaceId) {
      const slide = fx.slideId ? await storedContent().catch(() => null) : null;
      for (const row of slide?.content?.rows || []) if (typeof row.titleLogo === "string" && row.titleLogo.startsWith("/api/storage/branding/")) fx.storageKeys.push(row.titleLogo.slice("/api/storage/".length));
      await mods.admin.deleteWorkspace(fx.workspaceId, "cleanup");
      // deleteWorkspace logs "content.deleted_all" against the workspace; that row is fixture data too.
      await db.delete(schema.auditLogs).where(eq(schema.auditLogs.entityId, fx.workspaceId)).catch(() => undefined);
      if (fx.contentId) await db.delete(schema.auditLogs).where(eq(schema.auditLogs.entityId, fx.contentId)).catch(() => undefined);
      if (fx.outputId) await db.delete(schema.auditLogs).where(eq(schema.auditLogs.entityId, fx.outputId)).catch(() => undefined);
    }
    if (fx.userId) await db.delete(schema.users).where(eq(schema.users.id, fx.userId)).catch(() => undefined);
    for (const key of fx.storageKeys) await storage.delete(key).catch(() => undefined);
    await fs.rm(path.join(process.env.STORAGE_LOCAL_DIR || "/nonexistent", "branding", fx.workspaceId.replace(/[^a-zA-Z0-9_-]/g, "_")), { recursive: true, force: true }).catch(() => undefined);
    await fs.rm(tmp, { recursive: true, force: true }).catch(() => undefined);
    void like;
  }, 60_000);

  test("build a four-row list, reorder, switch value types, 9:16, persist, render, easy mode", async () => {
    const { ctx, page, errors } = await open(1440, 900);
    try {
      // The rows are a rail task of their own.
      await page.locator('.studio-rail [data-task-id="baris"]').waitFor();
      // Seeded from the content's four images, in order.
      expect((await previewRows(page)).map((row) => row.image)).toEqual([true, true, true, true]);
      await shot(page, "e2e-01-seeded-1440");

      // Header: title and subtitle parts.
      await page.locator("#ranking-title").fill("WEEKLY **ANIME** RATING");
      const parts = page.getByRole("textbox", { name: /Bagian subjudul/ });
      await parts.nth(0).fill("WEEK 3");
      await parts.nth(1).fill("SPRING");
      await parts.nth(2).fill("APRIL 13-19, 2026");
      await parts.nth(3).fill("IMDb");

      // Row 1 (open by default): title, pills, value, credit.
      await page.getByRole("textbox", { name: "Judul baris 1" }).fill("Langit Senja");
      await page.getByRole("textbox", { name: "Label kiri baris 1" }).fill("SEASON 4");
      await page.getByRole("textbox", { name: "Label kanan baris 1" }).fill("Episode 2");
      await page.getByPlaceholder("9.6").first().fill("9.1");
      await page.getByPlaceholder("@akun atau © Studio").first().fill("@sumbergambar");
      // Row 2: an uploaded transparent title logo.
      await page.locator(".rk-row").nth(1).locator(".rk-row__summary").click();
      await page.locator(".rk-row").nth(1).getByRole("button", { name: "Logo PNG" }).click();
      await page.locator(".rk-row").nth(1).locator(".rk-logo__upload input[type=file]").setInputFiles(fx.logoPath);
      await until("logo in preview", async () => (await previewRows(page))[1].title === "[logo]");
      await page.getByRole("textbox", { name: "Teks alternatif logo baris 2" }).fill("Seri Logo");
      // Row 3: right pill hidden.
      await page.locator(".rk-row").nth(2).locator(".rk-row__summary").click();
      await page.getByRole("checkbox", { name: "Tampilkan label kanan baris 3" }).uncheck();
      await until("preview texts", async () => {
        const rows = await previewRows(page);
        return rows[0].title === "Langit Senja" && rows[0].pill === "SEASON 4|Episode 2" && rows[0].value === "9.1" && !rows[2].pill.includes("|") && rows;
      });

      // Reorder: row 1 down.
      await page.getByRole("button", { name: "Turunkan baris 1" }).click();
      await until("reordered", async () => (await previewRows(page))[1].title === "Langit Senja");

      // Add a fifth row and give it an image from the picker, then remove it.
      await page.getByRole("button", { name: "Tambah baris" }).click();
      await page.getByRole("button", { name: "Pilih gambar baris 5" }).click();
      await page.getByRole("dialog").getByRole("button", { name: /^Pakai / }).nth(3).click();
      // The picker stays open for the position and zoom of the picture: Selesai closes it.
      await page.getByRole("dialog").getByRole("button", { name: "Selesai", exact: true }).click();
      await page.getByRole("textbox", { name: "Judul baris 5" }).fill("Baris Baru");
      await page.getByPlaceholder("9.6").last().fill("7.5");
      await until("five rows", async () => { const rows = await previewRows(page); return rows.length === 5 && rows[4].image && rows[4].title === "Baris Baru"; });
      await shot(page, "e2e-02-five-rows-1440");
      await page.getByRole("button", { name: "Hapus baris 5" }).click();
      await until("four rows", async () => (await previewRows(page)).length === 4);

      // Value types: rank, text, then scores sorted high to low.
      await page.getByRole("group", { name: "Jenis nilai" }).getByRole("button", { name: "Peringkat" }).click();
      await until("ranks", async () => (await previewRows(page)).map((row) => row.value).join() === "#1,#2,#3,#4");
      await page.getByRole("checkbox", { name: "Hitung mundur (3, 2, 1)" }).check();
      await until("countdown", async () => (await previewRows(page)).map((row) => row.value).join() === "#4,#3,#2,#1");
      await shot(page, "e2e-03-rank-1440");
      await page.getByRole("group", { name: "Jenis nilai" }).getByRole("button", { name: "Teks" }).click();
      await page.getByRole("group", { name: "Jenis nilai" }).getByRole("button", { name: "Skor" }).click();
      await page.getByRole("button", { name: "Nilai tertinggi dulu" }).click();
      await until("sorted scores", async () => { const values = (await previewRows(page)).map((row) => Number(row.value)); return values.length === 4 && values.every((value, i) => i === 0 || values[i - 1] >= value) && values; });

      // Overflow: an impossible title shows the Indonesian message; shortening clears it.
      await page.locator(".rk-row__summary").filter({ has: page.locator(".rk-row__num", { hasText: /^3$/ }) }).click();
      await page.getByRole("textbox", { name: "Judul baris 3" }).fill("Antidisestablishmentarianismeyangsangatpanjangsekali");
      await page.locator("#ranking-title").focus();
      // What is wrong waits in the header's chip; a screen reader hears it.
      const said = async () => (await page.getByTestId("notes-said").allInnerTexts()).join(" ");
      await until("issue said", async () => (await said()).includes("terlalu panjang. Persingkat atau pakai logo judul."));
      await shot(page, "e2e-04-overflow-1440");
      await page.getByRole("textbox", { name: "Judul baris 3" }).fill("Kota Hujan");
      await page.locator("#ranking-title").focus();
      await until("issue cleared", async () => !(await said()).includes("terlalu panjang"));

      // Media & Gaya: the 9:16 story format.
      const mediaTab = page.getByRole("tab", { name: "Media & Gaya" });
      if (await mediaTab.isVisible()) await mediaTab.click();
      await page.getByRole("button", { name: "Story 9:16" }).click();
      await until("9:16 preview", async () => (await previewFrame(page)).evaluate(() => document.querySelector("main")?.dataset.format === "9:16"));
      await shot(page, "e2e-05-story-1440");

      // Persistence: the server has it all after the autosave; a reload shows it again.
      await page.waitForTimeout(800);
      await until("saved", async () => (await page.locator(".studio-save").innerText()).includes("Tersimpan"));
      const saved = await storedContent();
      expect(saved.styleOverrides.rankingFormat).toBe("9:16");
      expect(saved.content).toMatchObject({ title: "WEEKLY **ANIME** RATING", subtitle: "WEEK 3 • SPRING • APRIL 13-19, 2026 • IMDb", valueType: "score", sortMode: "value", rankDescending: true });
      expect(saved.content.rows).toHaveLength(4);
      expect(saved.content.rows[0].titleMode).toBe("logo");
      expect(saved.content.rows[0].titleLogo).toStartWith(`/api/storage/branding/${fx.workspaceId}/ranking-logo_`);
      expect(saved.content.rows[1]).toMatchObject({ title: "Langit Senja", pillLeft: "SEASON 4", pillRight: "Episode 2", value: "9.1", credit: "@sumbergambar", image: fx.assetIds[0] });
      expect(saved.content.rows[2]).toMatchObject({ title: "Kota Hujan", showPillRight: false });
      await page.reload();
      // The rows are a rail task of their own.
      await page.locator('.studio-rail [data-task-id="baris"]').waitFor();
      const reloaded = await previewRows(page);
      expect(reloaded.some((row) => row.title === "[logo]")).toBe(true);
      expect(reloaded.some((row) => row.title === "Langit Senja" && row.value === "9.1")).toBe(true);
      expect(await (await previewFrame(page)).evaluate(() => document.querySelector("main")?.dataset.format)).toBe("9:16");

      // Render in the browser (client export) and check the stored PNG.
      await page.getByRole("button", { name: /^Render gambar/ }).first().click();
      const rendered = await until("render asset", async () => {
        const { db, schema } = mods.db;
        const { and, eq } = mods.drizzle;
        const [asset] = await db.select().from(schema.mediaAssets).where(and(eq(schema.mediaAssets.contentId, fx.contentId), eq(schema.mediaAssets.role, "render")));
        return asset;
      }, 60_000);
      expect([rendered.width, rendered.height]).toEqual([1080, 1920]);
      const png = new Uint8Array(await mods.storage.getStorageProvider().get(rendered.storageKey));
      expect([png[16] << 24 | png[17] << 16 | png[18] << 8 | png[19], png[20] << 24 | png[21] << 16 | png[22] << 8 | png[23]]).toEqual([1080, 1920]);
      await fs.writeFile(path.join(SHOTS, "e2e-client-render-9x16.png"), png);
      await shot(page, "e2e-06-rendered-1440");
      expect(errors).toEqual([]);
    } finally {
      await ctx.close();
    }

    // Phone width: the editor and its row list fit 375 px without horizontal scroll.
    const phone = await open(375, 812);
    try {
      // Phones: the rows are a task in the bottom bar (or a tile under Semua).
      await phone.page.locator(".studio-bottombar").waitFor();
      await openTask(phone.page, "Baris");
      await phone.page.locator(".rk-row").first().waitFor();
      await phone.page.waitForTimeout(600);
      expect(await phone.page.evaluate(() => document.documentElement.scrollWidth)).toBeLessThanOrEqual(375);
      const small = await phone.page.locator(".rk-row__tools button").first().boundingBox();
      expect(small.height).toBeGreaterThanOrEqual(44);
      await shot(phone.page, "e2e-07-editor-375");
      expect(phone.errors).toEqual([]);
    } finally {
      await phone.ctx.close();
    }
  }, 240_000);
});
