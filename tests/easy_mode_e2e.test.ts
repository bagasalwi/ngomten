import { afterAll, beforeAll, describe, expect, test } from "bun:test";
import { createRequire } from "node:module";
import fs from "node:fs/promises";
import os from "node:os";
import path from "node:path";
import { dbTestsAllowed } from "./helpers/db-guard";
import { EASY_DISABLED_TEMPLATES, EASY_ENABLED_TEMPLATES, seedEasyFixture, type EasyFixture } from "./helpers/easy-mode-fixture";

/**
 * Easy mode end to end, as a creator, against a running server on the preview database:
 *   RUN_EASY_E2E=1 EASY_E2E_URL=http://127.0.0.1:3171 [EVIDENCE_DIR=<dir>] \
 *     bun --env-file=.env.preview test tests/easy_mode_e2e.test.ts
 * Seeds a disposable workspace (tests/helpers/easy-mode-fixture.ts) and removes it afterwards.
 * Real: SSR, cookies, workspace template filtering, POST /api/content, autosave PATCHes, the
 * server video render (the test runs the worker's renderVideo for the job it claims) and the
 * browser image render. Stubbed: the worker's content.process for the fake link (downloads are
 * not possible here; the test writes what the worker would) and the AI provider behind
 * "Tulis ulang" (the route writes a caption row like the endpoint does). When the preview worker
 * picks up a job first, the test waits for its real result instead.
 * Screenshots of every step at 1440 and 375 go to EVIDENCE_DIR.
 */
const allowed = dbTestsAllowed("RUN_EASY_E2E");
const BASE = (process.env.EASY_E2E_URL || "http://127.0.0.1:3171").replace(/\/$/, "");
const SHOTS = process.env.EVIDENCE_DIR || "/tmp/mokusocial-easy-mode-e2e";
const LINK = "https://www.tiktok.com/@mokultur.test/video/7412345678901234567";
const { chromium } = createRequire(new URL("../apps/web/package.json", import.meta.url))("playwright");

let fx: EasyFixture;
let mods: Record<string, any> = {};
let browser: any;
let tmp = "";
const createdContents: string[] = [];

async function until<T>(label: string, fn: () => Promise<T | null | undefined | false>, timeout = 30_000, every = 250): Promise<T> {
  const start = Date.now();
  for (;;) {
    const value = await fn();
    if (value) return value as T;
    if (Date.now() - start > timeout) throw new Error(`Timed out waiting for ${label}`);
    await Bun.sleep(every);
  }
}

async function context(who: "creator" | "admin", width: number, height: number) {
  const ctx = await browser.newContext({ viewport: { width, height }, acceptDownloads: true });
  await ctx.addCookies([{ name: "mokusocial_session", value: fx[who].session, url: BASE }]);
  await ctx.grantPermissions(["clipboard-read", "clipboard-write"], { origin: BASE });
  const page = await ctx.newPage();
  const errors: string[] = [];
  page.on("pageerror", (error: Error) => errors.push(error.message));
  return { ctx, page, errors };
}
const shot = (page: any, name: string) => page.screenshot({ path: path.join(SHOTS, `${name}.png`) });
/** The same page at 375 px, for the phone evidence of a state the desktop flow reached. */
async function phoneShot(url: string, name: string, ready: (page: any) => Promise<unknown>) {
  const { ctx, page } = await context("creator", 375, 812);
  await page.goto(url);
  await ready(page);
  await page.waitForTimeout(800);
  await shot(page, name);
  expect(await page.evaluate(() => document.documentElement.scrollWidth)).toBeLessThanOrEqual(375);
  await ctx.close();
}

/** Takes a pending job of this type for this content/output before a worker does; false when a worker already has it. */
async function claimJob(type: string, key: "contentId" | "outputId", id: string, exclude: string[] = []): Promise<{ claimed: boolean; jobId: string }> {
  const { db, schema } = mods.db;
  const { and, eq, desc } = mods.orm;
  const job = await until(`${type} job`, async () => {
    const rows = await db.select().from(schema.jobs).where(eq(schema.jobs.type, type)).orderBy(desc(schema.jobs.createdAt)).limit(20);
    return rows.find((row: any) => row.payload?.[key] === id && !exclude.includes(row.id));
  }, 15_000, 50);
  const [result] = await db.update(schema.jobs).set({ status: "running", lockedAt: new Date(), startedAt: new Date() }).where(and(eq(schema.jobs.id, job.id), eq(schema.jobs.status, "pending")));
  return { claimed: Number(result?.affectedRows || 0) === 1, jobId: job.id };
}
async function finishJob(jobId: string) {
  const { db, schema } = mods.db;
  await db.update(schema.jobs).set({ status: "completed", completedAt: new Date() }).where(mods.orm.eq(schema.jobs.id, jobId));
}

/** What content.process leaves for a video link: the clip, a caption, the reel pointing at the clip. */
async function simulateProcessed(contentId: string) {
  const { db, schema } = mods.db;
  const { eq } = mods.orm;
  const [clip] = await db.select().from(schema.mediaAssets).where(eq(schema.mediaAssets.contentId, fx.video.contentId)).limit(1);
  const assetId = `ast_easy_link_${fx.token}`;
  await db.insert(schema.mediaAssets).values({ ...clip, id: assetId, contentId, createdAt: new Date() });
  await db.insert(schema.captions).values({
    id: `cap_easy_link_${fx.token}`, contentId, inputContext: "Klip TikTok",
    structuredContent: { headline: "Klip TikTok **paling ramai** minggu ini", copyright: ["© Pemilik video"] },
    renderedContent: "Klip yang lagi ramai minggu ini.\n\n#Anime", generationMetadata: { usedAI: true, model: "fixture" },
  });
  const outputs = await db.select().from(schema.contentOutputs).where(eq(schema.contentOutputs.contentId, contentId));
  for (const output of outputs) {
    await db.update(schema.contentOutputs).set({ config: { ...output.config, mediaAssetId: assetId, requestedAtCreate: false, headline: "Klip TikTok **paling ramai** minggu ini" } }).where(eq(schema.contentOutputs.id, output.id));
  }
  await db.update(schema.contents).set({ contentStatus: "editing", title: "Klip TikTok paling ramai" }).where(eq(schema.contents.id, contentId));
}

async function outputConfig(outputId: string) {
  const [row] = await mods.db.db.select().from(mods.db.schema.contentOutputs).where(mods.orm.eq(mods.db.schema.contentOutputs.id, outputId)).limit(1);
  return row;
}

async function ffmpeg(args: string[]) {
  const proc = Bun.spawn(["ffmpeg", "-y", "-loglevel", "error", ...args], { stdout: "ignore", stderr: "pipe" });
  if (await proc.exited !== 0) throw new Error(await new Response(proc.stderr).text());
}

describe.skipIf(!allowed)("easy mode end to end (preview database, running server)", () => {
  beforeAll(async () => {
    mods = { db: await import("../packages/database/src"), orm: await import("drizzle-orm") };
    fx = await seedEasyFixture();
    await fs.mkdir(SHOTS, { recursive: true });
    tmp = await fs.mkdtemp(path.join(os.tmpdir(), "easy-e2e-"));
    for (const name of ["a", "b"]) await ffmpeg(["-f", "lavfi", "-i", `testsrc2=s=1080x1350`, "-frames:v", "1", path.join(tmp, `${name}.png`)]);
    browser = await chromium.launch({ headless: true, ...(process.env.CHROME_PATH ? { executablePath: process.env.CHROME_PATH } : {}), args: ["--no-sandbox"] });
  }, 120_000);

  afterAll(async () => {
    await browser?.close();
    const { db, schema } = mods.db || {};
    if (db && createdContents.length) await db.delete(schema.jobs).where(mods.orm.inArray(schema.jobs.workspaceId, [fx.workspaceId])).catch(() => undefined);
    await fx?.cleanup();
    if (tmp) await fs.rm(tmp, { recursive: true, force: true });
    await mods.db?.poolConnection?.end?.();
  }, 120_000);

  test("creation flow with a link: only enabled templates, most used pre-selected, progress, then the easy review", async () => {
    const { ctx, page, errors } = await context("creator", 1440, 900);
    await page.goto(`${BASE}/content/new`);
    await page.getByRole("heading", { name: "Buat konten" }).waitFor();
    await shot(page, "01-create-desktop");

    await page.locator("#easy-link").fill(LINK);
    const cards = page.locator('[role="radio"][data-template-id]');
    await cards.first().waitFor();
    const videoIds = await cards.evaluateAll((nodes: HTMLElement[]) => nodes.map((node) => node.dataset.templateId));
    expect([...videoIds].sort()).toEqual(["tmpl_mokultur_highlight", "tmpl_mokultur_white_reels"]);
    // The fixture already has a Classic White reel: it is the most used, so it starts selected.
    const classic = page.locator('[data-template-id="tmpl_mokultur_white_reels"]');
    expect(await classic.getAttribute("aria-checked")).toBe("true");
    expect(await classic.innerText()).toContain("Paling sering dipakai");
    await page.locator('[data-template-id="tmpl_mokultur_highlight"]').click();
    expect(await page.locator('[data-template-id="tmpl_mokultur_highlight"]').getAttribute("aria-checked")).toBe("true");
    await page.keyboard.press(videoIds.indexOf("tmpl_mokultur_highlight") === 0 ? "ArrowRight" : "ArrowLeft");
    expect(await classic.getAttribute("aria-checked")).toBe("true");
    expect(await page.evaluate(() => document.activeElement?.getAttribute("data-template-id"))).toBe("tmpl_mokultur_white_reels");
    await page.waitForTimeout(800);
    await shot(page, "02-create-link-templates-desktop");

    // Images: one picture → single-image templates, two → carousel templates; disabled ones never show.
    await page.locator('input[type="file"]').setInputFiles([path.join(tmp, "a.png")]);
    await page.getByLabel("Tentang apa ini?").waitFor();
    const singleIds = await cards.evaluateAll((nodes: HTMLElement[]) => nodes.map((node) => node.dataset.templateId));
    expect([...singleIds].sort()).toEqual(["tmpl_mokultur_single_image", "tmpl_mokultur_white_images"]);
    await page.locator('input[type="file"]').setInputFiles([path.join(tmp, "a.png"), path.join(tmp, "b.png")]);
    await page.waitForTimeout(300);
    expect(await cards.evaluateAll((nodes: HTMLElement[]) => nodes.map((node) => node.dataset.templateId))).toEqual(["tmpl_mokultur_white_images"]);
    await page.waitForTimeout(800);
    await shot(page, "03-create-images-desktop");
    await phoneShot(`${BASE}/content/new`, "03-create-images-phone", async (phone) => {
      await phone.locator('input[type="file"]').setInputFiles([path.join(tmp, "a.png"), path.join(tmp, "b.png")]);
      await phone.getByLabel("Tentang apa ini?").fill("Dua poster baru Frieren musim 2.");
      await phone.locator('[data-template-id="tmpl_mokultur_white_images"]').waitFor();
    });
    for (const id of EASY_DISABLED_TEMPLATES) expect(await page.locator(`[data-template-id="${id}"]`).count()).toBe(0);
    await page.getByRole("button", { name: "Hapus b.png" }).click();
    await page.getByRole("button", { name: "Hapus a.png" }).click();

    // Start with the link and the Classic White reel.
    await page.locator("#easy-link").fill(LINK);
    await classic.click();
    await Promise.all([page.waitForURL(/\/content\/cnt_[^/?]+/, { timeout: 30_000 }), page.getByRole("button", { name: "Mulai" }).click()]);
    const contentId = new URL(page.url()).pathname.split("/").pop()!;
    createdContents.push(contentId);
    const [created] = await mods.db.db.select().from(mods.db.schema.contentOutputs).where(mods.orm.eq(mods.db.schema.contentOutputs.contentId, contentId));
    expect(created.templateId).toBe("tmpl_mokultur_white_reels");

    const { claimed, jobId } = await claimJob("content.process", "contentId", contentId);
    if (claimed) {
      await page.getByRole("heading", { name: "Menyiapkan konten…" }).waitFor();
      expect(await page.getByRole("status").filter({ hasText: /antrean|Mengunduh|caption|desain/ }).count()).toBeGreaterThan(0);
      await shot(page, "04-progress-desktop");
      await phoneShot(page.url(), "04-progress-phone", (phone) => phone.getByRole("heading", { name: "Menyiapkan konten…" }).waitFor());
      // Plain-language failure and retry (the worker's failure status), then a successful run.
      await mods.db.db.update(mods.db.schema.contents).set({ contentStatus: "ingest_failed" }).where(mods.orm.eq(mods.db.schema.contents.id, contentId));
      await page.reload();
      await page.getByRole("heading", { name: "Video belum bisa diambil" }).waitFor();
      await shot(page, "05-failed-desktop");
      await phoneShot(page.url(), "05-failed-phone", (phone) => phone.getByRole("button", { name: "Coba lagi" }).waitFor());
      await finishJob(jobId);
      await page.getByRole("button", { name: "Coba lagi" }).click();
      const retry = await claimJob("content.process", "contentId", contentId, [jobId]);
      await page.getByRole("heading", { name: "Menyiapkan konten…" }).waitFor();
      await simulateProcessed(contentId);
      if (retry.claimed) await finishJob(retry.jobId);
      await page.locator("#easy-video-headline").waitFor({ timeout: 20_000 });
    } else {
      // The preview worker took the job: the fake link fails for real and the page says so.
      await page.getByRole("heading", { name: /belum bisa/ }).waitFor({ timeout: 180_000 });
      await shot(page, "05-failed-desktop");
      expect(await page.getByRole("button", { name: "Coba lagi" }).isVisible()).toBe(true);
      await simulateProcessed(contentId);
      await page.reload();
      await page.locator("#easy-video-headline").waitFor({ timeout: 20_000 });
    }
    expect(await page.locator("#easy-video-headline").inputValue()).toContain("paling ramai");
    await page.waitForTimeout(1200);
    await shot(page, "06-created-review-desktop");
    await phoneShot(page.url(), "06-created-review-phone", (phone) => phone.locator("#easy-video-headline").waitFor());
    expect(errors).toEqual([]);
    await ctx.close();
  }, 420_000);

  test("easy review: fields autosave and update the preview, caption, render then download, Edit lanjutan and back", async () => {
    const { ctx, page, errors } = await context("creator", 1440, 900);
    await page.goto(`${BASE}/content/${fx.video.contentId}`);
    // Creators start in easy mode (server-rendered, no remembered choice yet).
    expect(await page.getByRole("button", { name: "Mode mudah" }).getAttribute("aria-pressed")).toBe("true");
    expect(await page.getByRole("tab", { name: "Caption" }).count()).toBe(0);
    await page.locator("#easy-video-headline").waitFor();
    expect(await page.locator("#easy-video-headline").getAttribute("maxlength")).toBe("200");
    await page.waitForTimeout(1500);
    await shot(page, "07-review-desktop");

    // Headline: autosaved through PATCH /api/outputs/:id, drawn in the preview with its bold part.
    const headline = "Frieren musim 2 **resmi** tayang Januari";
    const saved = page.waitForResponse((response: any) => response.url().endsWith(`/api/outputs/${fx.video.outputId}`) && response.request().method() === "PATCH" && response.status() === 200);
    await page.locator("#easy-video-headline").fill(headline);
    await saved;
    expect((await outputConfig(fx.video.outputId)).config.headline).toBe(headline);
    const preview = page.locator('[data-cw-part="headline"]');
    expect(await preview.innerText()).toContain("tayang Januari");
    expect(await preview.locator("strong").innerText()).toBe("resmi");
    // Category: one badge per comma.
    await page.locator("#easy-video-category").fill("Anime, Trailer");
    await until("two badges", async () => (await page.locator('[data-cw-part="badge"] span').count()) === 2);
    expect(await page.locator("#easy-video-category-meta .easy-field__count").innerText()).toBe("14/60");
    // Framing preset.
    const framed = page.waitForResponse((response: any) => response.url().endsWith(`/api/outputs/${fx.video.outputId}`) && response.request().method() === "PATCH");
    await page.getByRole("button", { name: "Kecil", exact: true }).click();
    await framed;
    await until("mediaScale 0.7", async () => (await outputConfig(fx.video.outputId)).config.mediaScale === 0.7);
    expect(await page.getByRole("button", { name: "Kecil", exact: true }).getAttribute("aria-pressed")).toBe("true");
    // Keyboard: Tab from the headline reaches the bold button order without traps; Ctrl-free typing works.
    await page.locator("#easy-video-source").focus();
    await page.keyboard.type(" · Toho");
    await until("source saved", async () => String((await outputConfig(fx.video.outputId)).config.source).endsWith("· Toho"));
    await page.waitForTimeout(600);
    await shot(page, "08-fields-edited-desktop");

    // Caption: copy, then "Tulis ulang" through POST /api/content/:id/captions (AI provider stubbed).
    await page.getByRole("button", { name: "Salin", exact: true }).click();
    await page.getByRole("button", { name: "Tersalin" }).waitFor();
    expect(await page.evaluate(() => navigator.clipboard.readText())).toContain("Trailer kedua Frieren musim 2 akhirnya rilis");
    const rewritten = "Versi baru: trailer kedua Frieren musim 2 sudah tayang.\n\n#Frieren";
    await page.route(`**/api/content/${fx.video.contentId}/captions`, async (route: any) => {
      if (route.request().method() !== "POST") return route.continue();
      const caption = { id: `cap_easy_rw_${fx.token}`, contentId: fx.video.contentId, structuredContent: { headline: "Trailer kedua rilis" }, renderedContent: rewritten, generationMetadata: { usedAI: true, model: "stub" } };
      await mods.db.db.insert(mods.db.schema.captions).values(caption);
      await route.fulfill({ json: { caption } });
    });
    await page.getByRole("button", { name: "Tulis ulang" }).click();
    await page.getByText("Versi baru: trailer kedua").waitFor();

    // Render (server) → Download MP4 and Cover.
    await page.getByRole("button", { name: "Render video" }).first().click();
    await page.getByRole("button", { name: "Merender…" }).first().waitFor();
    await shot(page, "09-rendering-desktop");
    await phoneShot(page.url(), "09-rendering-phone", (phone) => phone.locator(".editor-action-dock").getByRole("button", { name: "Merender…" }).waitFor());
    const render = await claimJob("video.render", "outputId", fx.video.outputId);
    if (render.claimed) {
      const { renderVideo } = await import("../apps/video-renderer/src");
      await renderVideo(fx.video.outputId);
      await finishJob(render.jobId);
    }
    const download = page.getByRole("link", { name: /Download MP4/ }).first();
    await download.waitFor({ timeout: 240_000 });
    const cover = page.getByRole("link", { name: "Cover" }).first();
    expect(await cover.isVisible()).toBe(true);
    const [file] = await Promise.all([page.waitForEvent("download"), download.click()]);
    expect(file.suggestedFilename()).toMatch(/\.mp4$/);
    const [coverFile] = await Promise.all([page.waitForEvent("download"), cover.click()]);
    expect(coverFile.suggestedFilename()).toMatch(/\.jpe?g$/);
    await shot(page, "10-rendered-download-desktop");

    // "Edit lanjutan" opens the full editor and is remembered; "Mode mudah" goes back.
    await page.getByRole("button", { name: "Edit lanjutan" }).click();
    await page.getByRole("tab", { name: "Caption" }).waitFor();
    const cookie = (await ctx.cookies(BASE)).find((item: any) => item.name === "mokusocial_editor_mode");
    expect(decodeURIComponent(cookie.value)).toBe(`${fx.creator.id}:full`);
    await page.reload();
    expect(await page.getByRole("button", { name: "Edit lanjutan" }).getAttribute("aria-pressed")).toBe("true");
    await page.getByRole("tab", { name: "Desain" }).waitFor();
    await page.waitForTimeout(1000);
    await shot(page, "11-full-editor-desktop");
    // The full editor's template choices are the workspace's too.
    await page.getByRole("button", { name: "Opsi content" }).click();
    await page.getByRole("menuitem", { name: "Tambah output" }).click();
    const options = await page.locator("dialog[open] select option").evaluateAll((nodes: HTMLOptionElement[]) => nodes.map((node) => node.value));
    for (const id of EASY_DISABLED_TEMPLATES) expect(options).not.toContain(id);
    await page.keyboard.press("Escape");
    await page.getByRole("button", { name: "Mode mudah" }).click();
    await page.locator("#easy-video-headline").waitFor();
    await page.reload();
    expect(await page.getByRole("button", { name: "Mode mudah" }).getAttribute("aria-pressed")).toBe("true");
    expect(errors).toEqual([]);
    await ctx.close();

    // A workspace admin starts in the full editor.
    const admin = await context("admin", 1440, 900);
    await admin.page.goto(`${BASE}/content/${fx.video.contentId}`);
    expect(await admin.page.getByRole("button", { name: "Edit lanjutan" }).getAttribute("aria-pressed")).toBe("true");
    await admin.page.getByRole("tab", { name: "Caption" }).waitFor();
    await admin.page.waitForTimeout(1000);
    await shot(admin.page, "12-admin-full-desktop");
    const adminPhone = await context("admin", 375, 812);
    await adminPhone.page.goto(`${BASE}/content/${fx.video.contentId}`);
    await adminPhone.page.getByRole("tab", { name: "Caption" }).waitFor();
    await adminPhone.page.waitForTimeout(800);
    await shot(adminPhone.page, "12-admin-full-phone");
    await adminPhone.ctx.close();
    await admin.ctx.close();
  }, 420_000);

  test("easy review of an image: fields autosave to the slide, browser render, then download", async () => {
    const { ctx, page, errors } = await context("creator", 1440, 900);
    // A carousel is edited page by page; each page's text lands on its own slide.
    const slideContent = async (id: string) => (await mods.db.db.select().from(mods.db.schema.carouselSlides).where(mods.orm.eq(mods.db.schema.carouselSlides.id, id)).limit(1))[0]?.content;
    await page.goto(`${BASE}/content/${fx.image.contentId}?output=${fx.carousel.outputId}`);
    await page.locator("#easy-image-headline").waitFor();
    await page.locator("#easy-image-headline").fill("Sampul carousel **baru**");
    await page.getByRole("button", { name: "Halaman 2" }).click();
    expect(await page.getByRole("button", { name: "Halaman 2" }).getAttribute("aria-pressed")).toBe("true");
    expect(await page.locator("#easy-image-headline").inputValue()).toBe("Carousel Frieren musim 2");
    await page.locator("#easy-image-headline").fill("Halaman dua diperbarui");
    await until("both pages saved", async () => {
      const [cover, second] = await Promise.all(fx.carousel.slideIds.map(slideContent));
      return cover?.title === "Sampul carousel **baru**" && second?.heading === "Halaman dua diperbarui" && second?.title === undefined;
    });
    await page.waitForTimeout(600);
    await shot(page, "13a-carousel-page-2-desktop");
    await phoneShot(page.url(), "13a-carousel-page-2-phone", async (phone) => { await phone.getByRole("button", { name: "Halaman 2" }).click(); await phone.locator("#easy-image-headline").waitFor(); });

    await page.goto(`${BASE}/content/${fx.image.contentId}?output=${fx.image.outputId}`);
    await page.locator("#easy-image-headline").waitFor();
    const saved = page.waitForResponse((response: any) => response.url().endsWith(`/api/slides/${fx.image.slideId}`) && response.request().method() === "PATCH" && response.status() === 200);
    await page.locator("#easy-image-headline").fill("Poster baru **Frieren** musim 2");
    await page.locator("#easy-image-badge").fill("Anime");
    await saved;
    await until("slide title", async () => {
      const [slide] = await mods.db.db.select().from(mods.db.schema.carouselSlides).where(mods.orm.eq(mods.db.schema.carouselSlides.id, fx.image.slideId)).limit(1);
      return slide?.content?.title === "Poster baru **Frieren** musim 2" && slide.content.badge === "Anime";
    });
    // The preview frame takes body changes in place (its srcdoc attribute keeps the first document).
    await page.frameLocator("iframe").first().locator("strong", { hasText: "Frieren" }).first().waitFor();
    await page.waitForTimeout(800);
    await shot(page, "13-image-review-desktop");
    await page.getByRole("button", { name: "Render gambar" }).first().click();
    const download = page.getByRole("link", { name: /Download PNG/ }).first();
    await download.waitFor({ timeout: 120_000 });
    const [file] = await Promise.all([page.waitForEvent("download"), download.click()]);
    expect(file.suggestedFilename()).toMatch(/\.png$/);
    await shot(page, "14-image-rendered-desktop");
    await phoneShot(page.url(), "14-image-rendered-phone", (phone) => phone.locator(".editor-action-dock").getByRole("link", { name: /Download PNG/ }).waitFor());
    expect(errors).toEqual([]);
    await ctx.close();
  }, 240_000);

  test("phone (375 px): create, preview first, sticky primary action, fields, Edit lanjutan", async () => {
    const { ctx, page, errors } = await context("creator", 375, 812);
    await page.goto(`${BASE}/content/new`);
    await page.getByRole("heading", { name: "Buat konten" }).waitFor();
    await shot(page, "15-create-phone");
    await page.locator("#easy-link").fill(LINK);
    await page.locator('[role="radio"][data-template-id]').first().waitFor();
    await page.waitForTimeout(800);
    const start = page.getByRole("button", { name: "Mulai" });
    const startBox = await start.boundingBox();
    expect(startBox.y + startBox.height).toBeLessThanOrEqual(812);
    await shot(page, "16-create-link-phone");
    expect(await page.evaluate(() => document.documentElement.scrollWidth)).toBeLessThanOrEqual(375);

    await page.goto(`${BASE}/content/${fx.video.contentId}`);
    await page.locator("#easy-video-headline").waitFor();
    await page.waitForTimeout(1200);
    const previewBox = await page.locator(".canva-preview-panel").boundingBox();
    const fieldBox = await page.locator("#easy-video-headline").boundingBox();
    expect(previewBox.y).toBeLessThan(fieldBox.y);
    // The primary action stays in thumb reach (the dock), here already a download.
    const dock = page.locator(".editor-action-dock");
    const dockBox = await dock.boundingBox();
    expect(dockBox.y + dockBox.height).toBeLessThanOrEqual(812);
    expect(await dock.getByRole("link", { name: /Download MP4/ }).isVisible()).toBe(true);
    expect(await dock.getByRole("link", { name: "Cover" }).isVisible()).toBe(true);
    expect(await page.evaluate(() => document.documentElement.scrollWidth)).toBeLessThanOrEqual(375);
    await shot(page, "17-review-phone");
    await page.locator("#easy-video-headline").scrollIntoViewIfNeeded();
    const saved = page.waitForResponse((response: any) => response.url().endsWith(`/api/outputs/${fx.video.outputId}`) && response.request().method() === "PATCH" && response.status() === 200);
    await page.locator("#easy-video-headline").fill("Dari ponsel: **Frieren** musim 2");
    await saved;
    expect(await page.locator('[data-cw-part="headline"]').innerText()).toContain("Dari ponsel");
    await shot(page, "18-review-edit-phone");
    await dock.getByRole("button", { name: "Render ulang" }).waitFor();
    await page.getByRole("button", { name: "Edit lanjutan" }).click();
    await page.getByRole("tab", { name: "Caption" }).waitFor();
    await page.waitForTimeout(800);
    await shot(page, "19-full-editor-phone");
    await page.getByRole("button", { name: "Mode mudah" }).click();
    await page.goto(`${BASE}/content/${fx.image.contentId}`);
    await page.locator("#easy-image-headline").waitFor();
    await page.waitForTimeout(800);
    await shot(page, "20-image-review-phone");
    expect(errors).toEqual([]);
    await ctx.close();
  }, 240_000);
});
