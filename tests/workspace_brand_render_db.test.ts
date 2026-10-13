import { afterAll, beforeAll, describe, expect, test } from "bun:test";
import fs from "node:fs/promises";
import os from "node:os";
import path from "node:path";
import { dbTestsAllowed } from "./helpers/db-guard";

/**
 * End to end through the real renderers (preview/test database only, after migration 0017):
 *   RUN_WORKSPACE_RENDER_DB_TESTS=1 [EVIDENCE_DIR=<dir>] bun --env-file=.env.preview test tests/workspace_brand_render_db.test.ts
 * Three workspaces render the same outputs (Classic White reel, Reels Card, Single Image carousel):
 * Mokultur, a workspace with a filled brand (uploaded logos, its own handles) and a new workspace
 * with an empty brand. renderVideo/renderCarousel load the brand from the output's workspace; the
 * HTML each one hands Chromium is captured and checked: the filled brand shows its logos and
 * handles, the empty brand renders without any logo, handle or Mokultur/Ngobrolin text. With
 * EVIDENCE_DIR set, the slide PNGs, a frame of each video and the captured HTML are saved there.
 * Needs Chromium and ffmpeg. Everything created is removed afterwards.
 */
const allowed = dbTestsAllowed("RUN_WORKSPACE_RENDER_DB_TESTS");
const token = `${Date.now().toString(36)}${Math.random().toString(36).slice(2, 6)}`;
const HEADLINE = "Dinamika manipulatif siswa teladan **yang pura-pura manis** demi validasi sosial";
const svg = (text: string, fill: string) =>
  `<svg xmlns="http://www.w3.org/2000/svg" width="600" height="200" viewBox="0 0 600 200"><rect width="600" height="200" rx="24" fill="${fill}"/><text x="300" y="122" font-family="Arial, sans-serif" font-size="64" font-weight="700" text-anchor="middle" fill="#ffffff">${text}</text></svg>`;
/** "mokultur"/"ngobrolin" outside template slugs and ids. */
const leaks = (html: string) => /mokultur|ngobrolin/i.test(html.replace(/tmpl_mokultur_[a-z_]+|mokultur-(white|reels-card|music-lyrics|highlight)/g, ""));

let mods: Record<string, any> = {};
const workspaces: Record<string, any> = {};
const contents: string[] = [];
const storageKeys: string[] = [];
const results: Record<string, { html: string[]; files: string[] }> = {};
let restoreSetContent: (() => void) | undefined;
let captured: string[] = [];
let tmp = "";

async function run(command: string[]) {
  const proc = Bun.spawn(command, { stdout: "ignore", stderr: "pipe" });
  const code = await proc.exited;
  if (code !== 0) throw new Error(`${command[0]} failed: ${await new Response(proc.stderr).text()}`);
}

describe.skipIf(!allowed)("workspace brands through the real renderers (database)", () => {
  beforeAll(async () => {
    mods = {
      db: await import("../packages/database/src"),
      engine: await import("../packages/content-engine/src"),
      storage: await import("../packages/storage/src"),
      admin: await import("../apps/web/src/lib/server/workspace-admin"),
      image: await import("../apps/image-renderer/src"),
      browser: await import("../apps/image-renderer/src/browser"),
      video: await import("../apps/video-renderer/src"),
      templates: await import("../packages/template-engine/src"),
    };
    const { db, schema } = mods.db;
    const { eq } = await import("drizzle-orm");
    tmp = await fs.mkdtemp(path.join(os.tmpdir(), "brand-render-"));

    // Every page the renderers fill goes through Page.setContent: record the HTML.
    const lease = await mods.browser.acquireRenderBrowser();
    const page = await lease.browser.newPage();
    const proto = Object.getPrototypeOf(page);
    const original = proto.setContent;
    proto.setContent = function (html: string, ...rest: unknown[]) { captured.push(html); return original.call(this, html, ...rest); };
    restoreSetContent = () => { proto.setContent = original; };
    await page.close();
    await lease.release?.();

    const storage = mods.storage.getStorageProvider();
    const filled = await mods.admin.createWorkspace({ name: `Render Seputar Test ${token}`, slug: `render-seputar-${token}` });
    const empty = await mods.admin.createWorkspace({ name: `Render Kosong Test ${token}`, slug: `render-kosong-${token}` });
    for (const [file, text, fill] of [["logo_main.svg", "SEPUTAR", "#5B21B6"], ["logo_second.svg", "OTAKU", "#DB2777"]] as const) {
      const key = `branding/${filled.id}/${file}`;
      await storage.put(key, Buffer.from(svg(text, fill)), "image/svg+xml");
      storageKeys.push(key);
    }
    const brand = mods.templates.storedBrand(mods.templates.normalizeBrand({
      primaryLogoUrl: `/api/storage/branding/${filled.id}/logo_main.svg`, primaryLogoName: "Seputar",
      secondaryLogoUrl: `/api/storage/branding/${filled.id}/logo_second.svg`, secondaryLogoName: "Otaku",
      instagram: "@seputarotaku.test", website: "seputarotaku.test", tiktok: "@seputarotaku.tt", youtube: "@seputarotakuTV",
      watermark: "SEPUTAROTAKU", byline: "Redaksi Seputarotaku", tagline: "SEPUTAR NEWS", category: "Otaku Update",
      accent: "#DB2777", ink: "#111111", highlight: "#A78BFA",
    }, filled.name));
    await db.update(schema.workspaces).set({ brand }).where(eq(schema.workspaces.id, filled.id));
    Object.assign(workspaces, { mokultur: { id: "ws_mokultur" }, filled, empty });

    // One source picture, shared by all three.
    const picture = path.join(tmp, "source.png");
    await run(["ffmpeg", "-y", "-loglevel", "error", "-f", "lavfi", "-i", "gradients=s=1080x1350:c0=0x1E3A8A:c1=0xF59E0B:x0=0:y0=0:x1=1080:y1=1350:type=linear", "-frames:v", "1", picture])
      .catch(() => run(["ffmpeg", "-y", "-loglevel", "error", "-f", "lavfi", "-i", "testsrc2=s=1080x1350", "-frames:v", "1", picture]));
    const pictureBytes = await fs.readFile(picture);

    for (const [key, workspace] of Object.entries(workspaces)) {
      const { content } = await mods.engine.contentEngine.createContent({
        workspaceId: workspace.id, title: `Render brand ${key} ${token}`, sourceType: "text", sourceText: "Render brand", context: "Render brand",
      });
      contents.push(content.id);
      const storageKey = mods.storage.StoragePath.sourceMedia(content.id, "source.png");
      await storage.put(storageKey, pictureBytes, "image/png");
      storageKeys.push(storageKey);
      const assetId = `ast_render_${key}_${token}`;
      await db.insert(schema.mediaAssets).values({ id: assetId, contentId: content.id, role: "source", type: "image", mimeType: "image/png", storageKey, originalFilename: "source.png", width: 1080, height: 1350 });
      workspace.contentId = content.id;
      workspace.assetId = assetId;
    }
  }, 60000);

  afterAll(async () => {
    restoreSetContent?.();
    const { db, schema } = mods.db ?? {};
    if (db) {
      const { inArray } = await import("drizzle-orm");
      if (contents.length) await db.delete(schema.contents).where(inArray(schema.contents.id, contents)).catch(() => undefined);
      for (const workspace of [workspaces.filled, workspaces.empty]) if (workspace) await mods.admin.deleteWorkspace(workspace.id, "test");
    }
    const storage = mods.storage?.getStorageProvider();
    for (const key of storageKeys) await storage?.delete?.(key).catch(() => undefined);
    await mods.image?.closeBrowser?.();
    if (tmp) await fs.rm(tmp, { recursive: true, force: true });
  });

  async function renderOutputs(key: string) {
    const workspace = workspaces[key];
    const storage = mods.storage.getStorageProvider();
    const out: { html: string[]; files: string[] } = { html: [], files: [] };
    const evidence = process.env.EVIDENCE_DIR ? path.join(process.env.EVIDENCE_DIR, key) : "";
    if (evidence) await fs.mkdir(evidence, { recursive: true });
    const save = async (name: string, bytes: Buffer | string) => { if (evidence) await fs.writeFile(path.join(evidence, name), bytes); };

    const videos = [
      { name: "classic-white-reel", templateId: "tmpl_mokultur_white_reels", config: { headline: HEADLINE, subtitle: "Rangkuman singkat.", source: "© COCO UZUKI / KODANSHA", mediaAssetId: workspace.assetId, logoType: "dual", footerType: "official-socials" } },
      { name: "reels-card", templateId: "tmpl_mokultur_reels_card", config: { headline: HEADLINE, source: "© COCO UZUKI / KODANSHA", mediaAssetId: workspace.assetId, logoType: "dual", footerType: "official-socials" } },
    ];
    for (const video of videos) {
      const output = await mods.engine.contentEngine.createOutput({ contentId: workspace.contentId, type: "video", name: video.name, templateId: video.templateId, config: video.config });
      captured = [];
      const result = await mods.video.renderVideo(output.id);
      storageKeys.push(result.storageKey);
      out.html.push(...captured);
      for (const [index, html] of captured.entries()) await save(`${video.name}-${index}.html`, html);
      const mp4 = path.join(tmp, `${key}-${video.name}.mp4`);
      await fs.writeFile(mp4, await storage.get(result.storageKey));
      const frame = path.join(tmp, `${key}-${video.name}.png`);
      await run(["ffmpeg", "-y", "-loglevel", "error", "-ss", "1", "-i", mp4, "-frames:v", "1", frame]);
      out.files.push(frame);
      await save(`${video.name}-frame.png`, await fs.readFile(frame));
    }

    const carousel = await mods.engine.contentEngine.createOutput({
      contentId: workspace.contentId, type: "carousel", name: "single-image", templateId: "tmpl_mokultur_single_image",
      initialSlides: [{ templateSlideType: "cover", content: { title: HEADLINE, body: "Rangkuman singkat.", source: "© COCO UZUKI / KODANSHA", image: workspace.assetId } }],
    });
    captured = [];
    const rendered = await mods.image.renderCarousel(carousel.id);
    out.html.push(...captured);
    for (const [index, html] of captured.entries()) await save(`single-image-${index}.html`, html);
    for (const [index, slide] of rendered.slideFiles.entries()) {
      storageKeys.push(slide.storageKey);
      const bytes = await storage.get(slide.storageKey);
      expect(bytes.length).toBeGreaterThan(1000);
      await save(`single-image-slide-${index + 1}.png`, bytes);
    }
    expect(out.html.length).toBeGreaterThanOrEqual(3);
    results[key] = out;
    return out;
  }

  test("Mokultur renders with its own logos and handles", async () => {
    const { html } = await renderOutputs("mokultur");
    const all = html.join("\n");
    expect(all).toContain("@mokultur");
    expect(all).toContain("mokultur.com");
  }, 180000);

  test("a filled brand renders its uploaded logos and its handles, nothing of Mokultur", async () => {
    const { html } = await renderOutputs("filled");
    const all = html.join("\n");
    const mainLogo = Buffer.from(svg("SEPUTAR", "#5B21B6")).toString("base64");
    const secondLogo = Buffer.from(svg("OTAKU", "#DB2777")).toString("base64");
    expect(all).toContain(mainLogo);
    expect(all).toContain(secondLogo);
    for (const handle of ["@seputarotaku.test", "seputarotaku.test", "@seputarotaku.tt", "@seputarotakuTV"]) expect(all).toContain(handle);
    expect(html.filter(leaks)).toEqual([]);
  }, 180000);

  test("an empty brand renders cleanly: no logo, no handle, no Mokultur or Ngobrolin", async () => {
    const { html } = await renderOutputs("empty");
    expect(html.filter(leaks)).toEqual([]);
    const all = html.join("\n");
    // No logo image is embedded and no social handle is drawn.
    expect(all).not.toMatch(/data:image\/(png|svg\+xml);base64/);
    expect(all).not.toMatch(/@(mokultur|seputarotaku)/i);
    expect(results.mokultur?.html.join("\n") ?? "").toContain("data:image/png;base64");
  }, 180000);
});
