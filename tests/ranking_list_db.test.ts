import { afterAll, beforeAll, describe, expect, test } from "bun:test";
import fs from "node:fs/promises";
import os from "node:os";
import path from "node:path";
import { dbTestsAllowed } from "./helpers/db-guard";
// These expectations are of the browser render path; the app may run images on the server (IMAGE_RENDER_EXECUTOR).
process.env.IMAGE_RENDER_EXECUTOR = "client";

/**
 * Ranking List against a real database (preview/test only, after migration 0020):
 *   RUN_RANKING_DB_TESTS=1 bun --env-file=.env.preview test tests/ranking_list_db.test.ts
 * - 0020 put the template in the bank, enabled for Mokultur as "Mokultur Ranking";
 * - an output is created with its cover (sample rows), rows are saved through the slide route
 *   (limits checked), extra slides are refused, a title logo goes through the branding upload;
 * - the server renderer (renderCarousel) renders it at 4:5 and 9:16, and refuses an incomplete list;
 * - the client render manifest carries the 9:16 canvas.
 * Needs Chromium and ffmpeg. Everything created is removed afterwards. PNGs go to RANKING_EVIDENCE_DIR.
 */
const allowed = dbTestsAllowed("RUN_RANKING_DB_TESTS");
const token = `${Date.now().toString(36)}${Math.random().toString(36).slice(2, 6)}`;
const ORIGIN = "http://localhost";
const ID = "tmpl_ranking_list_images";
const EVIDENCE = process.env.RANKING_EVIDENCE_DIR || path.join(os.tmpdir(), "ranking-evidence");
let mods: Record<string, any> = {};
let user: any;
let locals: any;
const contents: string[] = [];
const storageKeys: string[] = [];
let tmp = "";

async function call(route: any, method: string, params: Record<string, string>, body?: unknown, init: { form?: FormData } = {}) {
  const url = new URL("/x", ORIGIN);
  const request = init.form
    ? new Request(url, { method, headers: { origin: ORIGIN }, body: init.form })
    : new Request(url, { method, headers: { origin: ORIGIN, "content-type": "application/json" }, ...(body === undefined ? {} : { body: JSON.stringify(body) }) });
  try {
    const response: Response = await route[method]({ locals, params, request, url, cookies: { get: () => undefined, set() {}, delete() {} } });
    return { status: response.status, body: await response.clone().json().catch(() => null) };
  } catch (error: any) {
    if (typeof error?.status === "number") return { status: error.status, body: error.body ?? null };
    throw error;
  }
}
async function run(command: string[]) {
  const proc = Bun.spawn(command, { stdout: "ignore", stderr: "pipe" });
  if (await proc.exited !== 0) throw new Error(`${command[0]} failed: ${await new Response(proc.stderr).text()}`);
}
const pngSize = (bytes: Uint8Array) => [bytes[16] << 24 | bytes[17] << 16 | bytes[18] << 8 | bytes[19], bytes[20] << 24 | bytes[21] << 16 | bytes[22] << 8 | bytes[23]];

describe.skipIf(!allowed)("ranking list (database)", () => {
  beforeAll(async () => {
    mods = {
      db: await import("../packages/database/src"),
      drizzle: await import("drizzle-orm"),
      engine: await import("../packages/content-engine/src"),
      storage: await import("../packages/storage/src"),
      workspace: await import("../apps/web/src/lib/server/workspace"),
      outputs: await import("../apps/web/src/routes/api/content/[id]/outputs/+server"),
      assets: await import("../apps/web/src/routes/api/content/[id]/assets/+server"),
      slide: await import("../apps/web/src/routes/api/slides/[id]/+server"),
      slides: await import("../apps/web/src/routes/api/outputs/[id]/slides/+server"),
      branding: await import("../apps/web/src/routes/api/branding/upload/+server"),
      render: await import("../apps/web/src/routes/api/outputs/[id]/render/+server"),
      renderer: await import("../apps/image-renderer/src/render"),
    };
    const { db, schema } = mods.db;
    user = { id: `usr_rk_${token}`, username: `rk_${token}`, name: "Ranking Test", email: `rk_${token}@example.invalid`, role: "admin", sessionVersion: 1 };
    await db.insert(schema.users).values(user);
    const resolved = await mods.workspace.resolveWorkspace(user, "ws_mokultur");
    locals = { user, workspace: resolved.workspace, membership: resolved.membership, workspaces: resolved.workspaces };
    tmp = await fs.mkdtemp(path.join(os.tmpdir(), "ranking-db-"));
    await fs.mkdir(EVIDENCE, { recursive: true });
  });
  afterAll(async () => {
    if (!mods.db) return;
    const { db, schema } = mods.db;
    const { eq, inArray } = mods.drizzle;
    const storage = mods.storage.getStorageProvider();
    for (const contentId of contents) {
      const assets = await db.select().from(schema.mediaAssets).where(eq(schema.mediaAssets.contentId, contentId)).catch(() => []);
      for (const asset of assets) storageKeys.push(asset.storageKey);
      const outputs = await db.select({ id: schema.contentOutputs.id }).from(schema.contentOutputs).where(eq(schema.contentOutputs.contentId, contentId)).catch(() => []);
      if (outputs.length) {
        const ids = outputs.map((o: any) => o.id);
        await db.delete(schema.renders).where(inArray(schema.renders.outputId, ids)).catch(() => undefined);
        await db.delete(schema.carouselSlides).where(inArray(schema.carouselSlides.outputId, ids)).catch(() => undefined);
        await db.delete(schema.auditLogs).where(inArray(schema.auditLogs.entityId, ids)).catch(() => undefined);
      }
      await db.delete(schema.mediaAssets).where(eq(schema.mediaAssets.contentId, contentId)).catch(() => undefined);
      await db.delete(schema.contentOutputs).where(eq(schema.contentOutputs.contentId, contentId)).catch(() => undefined);
      await db.delete(schema.auditLogs).where(eq(schema.auditLogs.entityId, contentId)).catch(() => undefined);
      await db.delete(schema.contents).where(eq(schema.contents.id, contentId)).catch(() => undefined);
    }
    for (const key of storageKeys) await storage.delete(key).catch(() => undefined);
    // Local storage keeps the emptied content/<id> folders; remove them too.
    if (process.env.STORAGE_LOCAL_DIR) for (const contentId of contents) await fs.rm(path.join(process.env.STORAGE_LOCAL_DIR, "content", contentId), { recursive: true, force: true }).catch(() => undefined);
    if (user) await db.delete(schema.users).where(eq(schema.users.id, user.id)).catch(() => undefined);
    await fs.rm(tmp, { recursive: true, force: true }).catch(() => undefined);
    await mods.renderer.closeBrowser?.().catch?.(() => undefined);
  });

  test("0020: Ranking List is in the bank and enabled for Mokultur", async () => {
    const templates = await mods.engine.listWorkspaceTemplates("ws_mokultur");
    const row = templates.find((item: any) => item.id === ID);
    expect([row?.displayName, Boolean(row?.isEnabled && row?.bankActive)]).toEqual(["Mokultur Ranking", true]);
    expect(await mods.engine.isTemplateEnabledInWorkspace("ws_mokultur", ID)).toBe(true);
  });

  test("an output is edited through the routes and rendered at 4:5 and 9:16", async () => {
    const { content } = await mods.engine.contentEngine.createContent({ workspaceId: "ws_mokultur", sourceType: "text", sourceKey: `text:ranking-${token}`, sourceText: "Rating mingguan.", context: "Rating mingguan.", createdBy: user.id, enqueueProcessing: false });
    contents.push(content.id);
    // Four stills through the content upload route.
    const colors = ["0x2E4A6B", "0x4B2E5E", "0x1E5B3A", "0x6B2E2E"];
    const assetIds: string[] = [];
    for (const [i, color] of colors.entries()) {
      const file = path.join(tmp, `still-${i}.png`);
      await run(["ffmpeg", "-y", "-v", "error", "-f", "lavfi", "-i", `color=c=${color}:s=960x540,drawbox=x=520:y=120:w=260:h=260:color=white@0.6:t=fill`, "-frames:v", "1", file]);
      const form = new FormData();
      form.append("file", new File([await fs.readFile(file)], `still-${i}-${token}.png`, { type: "image/png" }));
      const uploaded = await call(mods.assets, "POST", { id: content.id }, undefined, { form });
      expect(uploaded.status).toBe(201);
      assetIds.push(uploaded.body.asset.id);
    }
    // A transparent title logo through the branding upload.
    const logoFile = path.join(tmp, "logo.png");
    await run(["ffmpeg", "-y", "-v", "error", "-f", "lavfi", "-i", "color=c=black@0.0:s=600x200,format=rgba,geq=r=241:g=255:b=50:a='if(between(X,40,560)*between(Y,60,140),255,0)'", "-frames:v", "1", logoFile]);
    const logoForm = new FormData();
    logoForm.append("file", new File([await fs.readFile(logoFile)], "logo.png", { type: "image/png" }));
    logoForm.append("category", "ranking-logo");
    const logo = await call(mods.branding, "POST", {}, undefined, { form: logoForm });
    expect(logo.status).toBe(200);
    expect(logo.body.url).toStartWith("/api/storage/branding/ws_mokultur/ranking-logo_");
    storageKeys.push(logo.body.storageKey);

    const created = await call(mods.outputs, "POST", { id: content.id }, { type: "carousel", name: "Gambar Tunggal: Ranking List", templateId: ID, config: { imageMode: "single", imageTemplateId: ID } });
    expect(created.status).toBe(201);
    const output = created.body.output;
    const { db, schema } = mods.db;
    const { eq } = mods.drizzle;
    const [cover] = await db.select().from(schema.carouselSlides).where(eq(schema.carouselSlides.outputId, output.id));
    expect(cover.content).toMatchObject({ title: "WEEKLY ANIME RATING", valueType: "score" });
    expect(cover.content.rows).toHaveLength(4);

    const rows = [
      { id: "a", image: assetIds[0], title: "Langit Senja", pillLeft: "SEASON 4", pillRight: "Episode 2", value: "9.6", credit: "@sumbergambar" },
      { id: "b", image: assetIds[1], titleMode: "logo", titleLogo: logo.body.url, title: "Logo Seri", pillLeft: "SEASON 2", pillRight: "Episode 3", value: "9.4" },
      { id: "c", image: assetIds[2], title: "Kota Hujan", titleFont: "sans", pillLeft: "SEASON 1", pillRight: "Episode 3", value: "9.0" },
      { id: "d", image: assetIds[3], title: "Pedang", titleFont: "condensed", pillLeft: "SEASON 2", pillRight: "Episode 2", value: "8.8" },
    ];
    const tooMany = await call(mods.slide, "PATCH", { id: cover.id }, { content: { ...cover.content, rows: Array.from({ length: 9 }, () => rows[0]) } });
    expect([tooMany.status, tooMany.body.error]).toEqual([400, "Ranking List memuat maksimal 8 baris."]);
    const foreignLogo = await call(mods.slide, "PATCH", { id: cover.id }, { content: { ...cover.content, rows: [{ ...rows[1], titleLogo: "/api/storage/content/x.png" }, rows[0]] } });
    expect([foreignLogo.status, foreignLogo.body.error]).toEqual([400, "Logo judul baris 1 harus diunggah lewat Mokusocial."]);
    const badStyle = await call(mods.slide, "PATCH", { id: cover.id }, { styleOverrides: { rankingFormat: "1:1" } });
    expect([badStyle.status, badStyle.body.error]).toEqual([400, "Format Ranking List harus 4:5 atau 9:16."]);
    const saved = await call(mods.slide, "PATCH", { id: cover.id }, { content: { ...cover.content, subtitle: "WEEK 3 • SPRING • IMDb", rows } });
    expect(saved.status).toBe(200);
    const extra = await call(mods.slides, "POST", { id: output.id }, { templateSlideType: "textImage" });
    expect([extra.status, extra.body?.message]).toEqual([400, "Ranking List memakai satu gambar; tambahkan baris di daftar, bukan slide."]);

    const storage = mods.storage.getStorageProvider();
    const four = await mods.renderer.renderCarousel(output.id);
    const fourPng = new Uint8Array(await storage.get(four.slideFiles[0].storageKey));
    expect(pngSize(fourPng)).toEqual([1080, 1350]);
    await fs.writeFile(path.join(EVIDENCE, "db-render-4x5.png"), fourPng);

    // 9:16 with seven rows (more than 4:5 holds).
    const seven = [...rows, ...rows.slice(0, 3).map((row, i) => ({ ...row, id: `x${i}`, titleMode: "text", value: (8.6 - i * 0.2).toFixed(1) }))];
    expect((await call(mods.slide, "PATCH", { id: cover.id }, { content: { ...saved.body.slide.content, rows: seven } })).status).toBe(200);
    const tooTall = await mods.renderer.renderCarousel(output.id).then(() => "rendered", (error: Error) => error.message);
    expect(tooTall).toBe("Format 4:5 memuat maksimal 6 baris. Hapus 1 baris atau pilih format 9:16.");
    expect((await call(mods.slide, "PATCH", { id: cover.id }, { styleOverrides: { rankingFormat: "9:16", rankingValueStyle: "filled" } })).status).toBe(200);
    const nine = await mods.renderer.renderCarousel(output.id);
    const ninePng = new Uint8Array(await storage.get(nine.slideFiles[0].storageKey));
    expect(pngSize(ninePng)).toEqual([1080, 1920]);
    await fs.writeFile(path.join(EVIDENCE, "db-render-9x16.png"), ninePng);
    // Both renders write the slide's key; the newer asset row records the 9:16 size.
    const assets = await db.select().from(schema.mediaAssets).where(eq(schema.mediaAssets.storageKey, nine.slideFiles[0].storageKey));
    expect(assets.map((asset: any) => `${asset.width}x${asset.height}`).sort()).toEqual(["1080x1350", "1080x1920"]);

    // The client render manifest carries the page's canvas.
    const manifest = await call(mods.render, "POST", { id: output.id }, {});
    expect([manifest.body.mode, manifest.body.manifest.width, manifest.body.manifest.height]).toEqual(["client", 1080, 1920]);
  }, 120000);
});
