import { afterAll, beforeAll, describe, expect, test } from "bun:test";
import fs from "node:fs/promises";
import os from "node:os";
import path from "node:path";
import { dbTestsAllowed } from "./helpers/db-guard";

/**
 * Reels Quote, Compare and Facts against a real database (preview/test only, after migration 0019):
 *   RUN_REELS_DESIGN_DB_TESTS=1 bun --env-file=.env.preview test tests/reels_designs_db.test.ts
 * - 0019 put the three templates in the bank, enabled for Mokultur under its display names;
 * - outputs are created with them (template defaults + brand highlight) and checked on save (media B
 *   must be this content's own media);
 * - the media upload takes a video with accept=video and probes it, and refuses one without;
 * - the second-link import route refuses an unsupported link, finds an imported asset, and reports
 *   a job's state (no job is queued here: the preview worker would download it);
 * - a Compare output (Bergantian) renders end to end through renderVideo (media B looked up and probed).
 * Needs ffmpeg and Chromium. Everything created is removed afterwards.
 */
const allowed = dbTestsAllowed("RUN_REELS_DESIGN_DB_TESTS");
const token = `${Date.now().toString(36)}${Math.random().toString(36).slice(2, 6)}`;
const ORIGIN = "http://localhost";
const IDS = ["tmpl_reels_quote", "tmpl_reels_compare", "tmpl_reels_facts"];
let mods: Record<string, any> = {};
let user: any;
let locals: any;
const contents: string[] = [];
const storageKeys: string[] = [];
const jobIds: string[] = [];
let tmp = "";

async function call(route: any, method: string, params: Record<string, string>, body?: unknown, init: { form?: FormData; search?: string } = {}) {
  const url = new URL(`/x${init.search || ""}`, ORIGIN);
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

describe.skipIf(!allowed)("reels designs (database)", () => {
  beforeAll(async () => {
    mods = {
      db: await import("../packages/database/src"),
      drizzle: await import("drizzle-orm"),
      engine: await import("../packages/content-engine/src"),
      storage: await import("../packages/storage/src"),
      shared: await import("../packages/shared/src"),
      workspace: await import("../apps/web/src/lib/server/workspace"),
      outputs: await import("../apps/web/src/routes/api/content/[id]/outputs/+server"),
      output: await import("../apps/web/src/routes/api/outputs/[id]/+server"),
      assets: await import("../apps/web/src/routes/api/content/[id]/assets/+server"),
      importRoute: await import("../apps/web/src/routes/api/content/[id]/assets/import/+server"),
      translate: await import("../apps/web/src/routes/api/outputs/[id]/quote-translate/+server"),
      video: await import("../apps/video-renderer/src"),
    };
    const { db, schema } = mods.db;
    user = { id: `usr_rd_${token}`, username: `rd_${token}`, name: "Reels Design Test", email: `rd_${token}@example.invalid`, role: "admin", sessionVersion: 1 };
    await db.insert(schema.users).values(user);
    const resolved = await mods.workspace.resolveWorkspace(user, "ws_mokultur");
    locals = { user, workspace: resolved.workspace, membership: resolved.membership, workspaces: resolved.workspaces };
    tmp = await fs.mkdtemp(path.join(os.tmpdir(), "reels-db-"));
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
      if (outputs.length) await db.delete(schema.renders).where(inArray(schema.renders.outputId, outputs.map((o: any) => o.id))).catch(() => undefined);
      await db.delete(schema.mediaAssets).where(eq(schema.mediaAssets.contentId, contentId)).catch(() => undefined);
      await db.delete(schema.contentOutputs).where(eq(schema.contentOutputs.contentId, contentId)).catch(() => undefined);
      await db.delete(schema.auditLogs).where(eq(schema.auditLogs.entityId, contentId)).catch(() => undefined);
      await db.delete(schema.contents).where(eq(schema.contents.id, contentId)).catch(() => undefined);
    }
    if (jobIds.length) await db.delete(schema.jobs).where(inArray(schema.jobs.id, jobIds)).catch(() => undefined);
    for (const key of storageKeys) await storage.delete(key).catch(() => undefined);
    if (user) await db.delete(schema.users).where(eq(schema.users.id, user.id)).catch(() => undefined);
    await fs.rm(tmp, { recursive: true, force: true }).catch(() => undefined);
    const { closeRenderBrowser } = await import("../apps/image-renderer/src/browser");
    await closeRenderBrowser?.().catch?.(() => undefined);
  });

  async function newContent(name: string) {
    const { content } = await mods.engine.contentEngine.createContent({ workspaceId: "ws_mokultur", sourceType: "text", sourceKey: `text:reels-${name}-${token}`, sourceText: "Kota Senja.", context: "Kota Senja.", createdBy: user.id, enqueueProcessing: false });
    contents.push(content.id);
    return content;
  }

  test("0019: the three designs are in the bank and enabled for Mokultur", async () => {
    const templates = await mods.engine.listWorkspaceTemplates("ws_mokultur");
    const rows = templates.filter((row: any) => IDS.includes(row.id));
    expect(rows.map((row: any) => [row.id, row.displayName, Boolean(row.isEnabled && row.bankActive)]).sort()).toEqual([
      ["tmpl_reels_compare", "Mokultur Reels · Perbandingan", true], ["tmpl_reels_facts", "Mokultur Reels · Fakta Menarik", true], ["tmpl_reels_quote", "Mokultur Reels · Kutipan Karakter", true],
    ]);
    for (const id of IDS) expect(await mods.engine.isTemplateEnabledInWorkspace("ws_mokultur", id)).toBe(true);
  });

  test("outputs: created with defaults and the brand's highlight, checked on save, media B from this content only", async () => {
    const content = await newContent("outputs");
    const other = await newContent("other");
    const { db, schema } = mods.db;
    await db.insert(schema.mediaAssets).values([
      { id: `ast_rd_own_${token}`, contentId: content.id, role: "source", type: "image", mimeType: "image/png", storageKey: `x/${token}/own.png`, originalFilename: "own.png" },
      { id: `ast_rd_other_${token}`, contentId: other.id, role: "source", type: "image", mimeType: "image/png", storageKey: `x/${token}/other.png`, originalFilename: "other.png" },
    ]);
    const quote = await call(mods.outputs, "POST", { id: content.id }, { type: "video", name: "Kutipan", templateId: "tmpl_reels_quote", config: { layoutStyle: "reels-quote", quoteText: "Kalau besok kota ini hilang." } });
    expect(quote.status).toBe(201);
    expect([quote.body.output.config.layoutStyle, quote.body.output.config.accentColor, quote.body.output.config.quoteFont, quote.body.output.config.quoteText]).toEqual(["reels-quote", "#F1FF32", "Noto Serif JP", "Kalau besok kota ini hilang."]);
    const facts = await call(mods.outputs, "POST", { id: content.id }, { type: "video", name: "Fakta", templateId: "tmpl_reels_facts", config: { layoutStyle: "reels-facts" } });
    expect(facts.status).toBe(201);
    // Facts are per output: the stored config has none yet and resolves to two empty ones.
    const { resolveReelsDesign } = await import("../packages/template-engine/src");
    expect(resolveReelsDesign(facts.body.output.config).facts).toHaveLength(2);
    const bad = await call(mods.output, "PATCH", { id: facts.body.output.id }, { config: { ...facts.body.output.config, facts: [{ title: "Satu", body: "", source: "", seconds: null }] } });
    expect([bad.status, bad.body.error]).toEqual([400, "Isi 2–5 fakta."]);

    const created = await call(mods.outputs, "POST", { id: content.id }, { type: "video", name: "Perbandingan", templateId: "tmpl_reels_compare", config: { layoutStyle: "reels-compare", headline: "A vs **B**" } });
    expect(created.status).toBe(201);
    const output = created.body.output;
    expect([output.config.highlightColor, output.config.labelBBg, resolveReelsDesign(output.config).labelA]).toEqual(["#F1FF32", "#F1FF32", "TRAILER 1"]);
    const foreign = await call(mods.output, "PATCH", { id: output.id }, { config: { ...output.config, secondaryAssetId: `ast_rd_other_${token}` } });
    expect([foreign.status, foreign.body.error]).toEqual([400, "Media B harus media dari konten ini."]);
    const own = await call(mods.output, "PATCH", { id: output.id }, { config: { ...output.config, secondaryAssetId: `ast_rd_own_${token}`, playbackMode: "sequence", frameBTop: 1040 } });
    expect(own.status).toBe(200);
    const range = await call(mods.output, "PATCH", { id: output.id }, { config: { ...output.config, vsSize: 999 } });
    expect(range.status).toBe(400);
    // Saran terjemahan is for Quote outputs, with a line to translate.
    expect((await call(mods.translate, "POST", { id: output.id }, { text: "Hola" })).status).toBe(400);
    expect((await call(mods.translate, "POST", { id: quote.body.output.id }, { text: "" })).body.error).toBe("Pilih atau ketik baris asli dulu.");
  });

  test("media upload: a video with accept=video (probed), refused without it", async () => {
    const content = await newContent("upload");
    const file = path.join(tmp, "b.mp4");
    await run(["ffmpeg", "-y", "-v", "error", "-f", "lavfi", "-i", `color=c=0x0000FF:s=640x360:r=30:d=2`, "-f", "lavfi", "-i", "sine=frequency=660:duration=2", "-c:v", "libx264", "-preset", "ultrafast", "-pix_fmt", "yuv420p", "-c:a", "aac", "-shortest", file]);
    const bytes = await fs.readFile(file);
    const form = (accept: boolean) => { const data = new FormData(); data.append("file", new File([bytes], `trailer-2-${token}.mp4`, { type: "video/mp4" })); if (accept) data.append("accept", "video"); return data; };
    const refused = await call(mods.assets, "POST", { id: content.id }, undefined, { form: form(false) });
    expect([refused.status, refused.body?.message]).toEqual([400, "Hanya file gambar yang dapat diunggah."]);
    const uploaded = await call(mods.assets, "POST", { id: content.id }, undefined, { form: form(true) });
    expect(uploaded.status).toBe(201);
    expect(uploaded.body.asset).toMatchObject({ type: "video", role: "source", width: 640, height: 360, metadata: { hasAudio: true, uploadedFrom: "content-editor" } });
    expect(uploaded.body.asset.duration).toBeCloseTo(2, 0);
    storageKeys.push(uploaded.body.asset.storageKey);
    const again = await call(mods.assets, "POST", { id: content.id }, undefined, { form: form(true) });
    expect([again.status, again.body.reused]).toEqual([200, true]);
    const broken = new FormData();
    broken.append("file", new File([Buffer.from("not a video at all")], "broken.mp4", { type: "video/mp4" }));
    broken.append("accept", "video");
    expect((await call(mods.assets, "POST", { id: content.id }, undefined, { form: broken })).body?.message).toBe("File video tidak valid atau rusak.");
  });

  test("second link: an unsupported link is refused, an imported one is found, a job's state is reported", async () => {
    const content = await newContent("import");
    const { db, schema } = mods.db;
    expect((await call(mods.importRoute, "POST", { id: content.id }, { url: "https://example.com/video.mp4" })).status).toBe(400);
    const url = "https://www.youtube.com/watch?v=dQw4w9WgXcQ";
    const assetId = mods.shared.linkedMediaAssetId(content.id, url);
    await db.insert(schema.mediaAssets).values({ id: assetId, contentId: content.id, role: "source", type: "video", mimeType: "video/mp4", storageKey: `x/${token}/link.mp4`, originalFilename: "link.mp4", duration: 3 });
    const found = await call(mods.importRoute, "POST", { id: content.id }, { url });
    expect([found.status, found.body.status, found.body.asset.id]).toEqual([200, "completed", assetId]);
    // Job states, with job rows written here (never picked up: they are already done).
    const failed = `job_rd_failed_${token}`, done = `job_rd_done_${token}`;
    jobIds.push(failed, done);
    await db.insert(schema.jobs).values([
      { id: failed, workspaceId: "ws_mokultur", type: "media.import", status: "failed", payload: { contentId: content.id, url: "https://www.youtube.com/watch?v=aaaaaaaaaaa" }, attempt: 1, maxAttempt: 3, error: "Video terlalu panjang. Batas impor adalah 20 menit." },
      { id: done, workspaceId: "ws_mokultur", type: "media.import", status: "completed", payload: { contentId: content.id, url }, attempt: 1, maxAttempt: 3 },
    ]);
    expect((await call(mods.importRoute, "GET", { id: content.id }, undefined, { search: `?jobId=${failed}` })).body).toEqual({ status: "failed", error: "Video terlalu panjang. Batas impor adalah 20 menit." });
    const completed = await call(mods.importRoute, "GET", { id: content.id }, undefined, { search: `?jobId=${done}` });
    expect([completed.body.status, completed.body.asset.id]).toEqual(["completed", assetId]);
    expect((await call(mods.importRoute, "GET", { id: contents[0] }, undefined, { search: `?jobId=${done}` })).status).toBe(404);
  });

  test("a Compare output (Bergantian) renders through renderVideo with media B", async () => {
    const content = await newContent("render");
    const { db, schema } = mods.db;
    const storage = mods.storage.getStorageProvider();
    const a = path.join(tmp, "a.mp4"), b = path.join(tmp, "b2.mp4");
    await run(["ffmpeg", "-y", "-v", "error", "-f", "lavfi", "-i", "color=c=0xFF00FF:s=1280x720:r=30:d=2", "-f", "lavfi", "-i", "sine=frequency=440:duration=2", "-c:v", "libx264", "-preset", "ultrafast", "-pix_fmt", "yuv420p", "-c:a", "aac", "-shortest", a]);
    await run(["ffmpeg", "-y", "-v", "error", "-f", "lavfi", "-i", "color=c=0x0000FF:s=1280x720:r=30:d=1.5", "-c:v", "libx264", "-preset", "ultrafast", "-pix_fmt", "yuv420p", b]);
    const keyA = mods.storage.StoragePath.sourceMedia(content.id, `a-${token}.mp4`), keyB = mods.storage.StoragePath.sourceMedia(content.id, `b-${token}.mp4`);
    await storage.putFile(keyA, a, "video/mp4");
    await storage.putFile(keyB, b, "video/mp4");
    storageKeys.push(keyA, keyB);
    await db.insert(schema.mediaAssets).values([
      { id: `ast_rd_a_${token}`, contentId: content.id, role: "source", type: "video", mimeType: "video/mp4", storageKey: keyA, originalFilename: "a.mp4", duration: 2 },
      { id: `ast_rd_b_${token}`, contentId: content.id, role: "source", type: "video", mimeType: "video/mp4", storageKey: keyB, originalFilename: "b.mp4", duration: 1.5 },
    ]);
    const created = await call(mods.outputs, "POST", { id: content.id }, { type: "video", name: "Perbandingan", templateId: "tmpl_reels_compare", config: { layoutStyle: "reels-compare", headline: "A vs **B**", caption: "Keterangan.", mediaAssetId: `ast_rd_a_${token}`, secondaryAssetId: `ast_rd_b_${token}`, playbackMode: "sequence" } });
    expect(created.status).toBe(201);
    const result = await mods.video.renderVideo(created.body.output.id);
    storageKeys.push(result.storageKey);
    const [row] = await db.select().from(schema.contentOutputs).where(mods.drizzle.eq(schema.contentOutputs.id, created.body.output.id));
    expect(row.status).toBe("rendered");
    const file = path.join(tmp, "out.mp4");
    await fs.writeFile(file, await storage.get(result.storageKey));
    const probe = Bun.spawnSync(["ffprobe", "-v", "error", "-show_entries", "format=duration:stream=codec_type,width,height", "-of", "json", file]);
    const info = JSON.parse(probe.stdout.toString());
    expect(Math.abs(Number(info.format.duration) - 3.5)).toBeLessThan(0.1);
    expect(info.streams.map((s: any) => s.codec_type).sort()).toEqual(["audio", "video"]);
    expect(info.streams.find((s: any) => s.codec_type === "video")).toMatchObject({ width: 1080, height: 1920 });
    // Media B missing: the render stops with the Indonesian message.
    await db.update(schema.contentOutputs).set({ config: { ...row.config, secondaryAssetId: "" } }).where(mods.drizzle.eq(schema.contentOutputs.id, row.id));
    await expect(mods.video.renderVideo(row.id)).rejects.toThrow("Pilih media B sebelum render.");
  }, 180000);
});
