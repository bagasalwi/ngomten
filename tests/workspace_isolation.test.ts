import { afterAll, beforeAll, describe, expect, test } from "bun:test";
import { dbTestsAllowed } from "./helpers/db-guard";
// These expectations are of the browser render path; the app may run images on the server (IMAGE_RENDER_EXECUTOR).
process.env.IMAGE_RENDER_EXECUTOR = "client";

/**
 * Workspaces against a real database (preview/test only):
 *   RUN_WORKSPACE_DB_TESTS=1 bun --env-file=.env.preview test tests/workspace_isolation.test.ts
 * Two workspaces with one creator each (plus an admin for B): neither creator can list or open
 * the other's content, outputs, slides, captions, renders, assets, brand kits or jobs (404 by id),
 * content is created in the creator's own workspace, and the same source URL can be imported in
 * both. Then the creator role: 403 on every admin surface, but create, edit (including the
 * Classic White drag), render and download work. Everything created here is removed afterwards.
 */
const allowed = dbTestsAllowed("RUN_WORKSPACE_DB_TESTS");
const token = `${Date.now().toString(36)}${Math.random().toString(36).slice(2, 6)}`;
const ORIGIN = "http://localhost";
const SAME_URL = `https://www.youtube.com/watch?v=wsIso${token.slice(0, 6)}`;
const PNG = Uint8Array.from(Buffer.from("iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAQAAAC1HAwCAAAAC0lEQVR42mNkYAAAAAYAAjCB0C8AAAAASUVORK5CYII=", "base64"));

let mods: Record<string, any> = {};
let wsA: any, wsB: any;
const users: Record<string, any> = {};
const created = { contentA: "", contentB: "", outputA: "", carouselA: "", slideA: "", captionA: "", renderA: "", assetA: "", kitA: "", jobA: "" };

/** What hooks.server.ts would put in locals for this user with this workspace cookie. */
async function localsFor(user: any, workspaceId: string) {
  const resolved = await mods.workspace.resolveWorkspace(user, workspaceId);
  return { user, workspace: resolved.workspace, membership: resolved.membership, workspaces: resolved.workspaces };
}
async function call(route: any, method: string, locals: any, { params = {}, body, path = "/x", headers = {} }: { params?: Record<string, string>; body?: unknown; path?: string; headers?: Record<string, string> } = {}) {
  const url = new URL(path, ORIGIN);
  const isBinary = body instanceof Uint8Array;
  const request = new Request(url, {
    method,
    headers: { origin: ORIGIN, ...(isBinary ? {} : { "content-type": "application/json" }), ...headers },
    ...(body === undefined ? {} : { body: isBinary ? body : JSON.stringify(body) }),
  });
  try {
    const response: Response = await route[method]({ locals, params, request, url, cookies: { get: () => undefined, set() {}, delete() {} } });
    return { status: response.status, body: await response.clone().json().catch(() => null) };
  } catch (error: any) {
    if (typeof error?.status === "number") return { status: error.status, body: error.body ?? null, location: error.location };
    throw error;
  }
}
async function pageLoad(page: any, locals: any, params: Record<string, string> = {}, path = "/x") {
  try {
    return { status: 200, data: await page.load({ locals, params, url: new URL(path, ORIGIN) }) };
  } catch (error: any) {
    if (typeof error?.status === "number") return { status: error.status, location: error.location, data: null };
    throw error;
  }
}

describe.skipIf(!allowed)("workspace isolation and roles (database)", () => {
  beforeAll(async () => {
    mods = {
      db: await import("../packages/database/src"),
      drizzle: await import("drizzle-orm"),
      engine: await import("../packages/content-engine/src"),
      workspace: await import("../apps/web/src/lib/server/workspace"),
      admin: await import("../apps/web/src/lib/server/workspace-admin"),
      brandKits: await import("../apps/web/src/lib/server/brand-kits"),
      content: await import("../apps/web/src/routes/api/content/+server"),
      contentId: await import("../apps/web/src/routes/api/content/[id]/+server"),
      contentOutputs: await import("../apps/web/src/routes/api/content/[id]/outputs/+server"),
      outputs: await import("../apps/web/src/routes/api/outputs/[id]/+server"),
      outputRender: await import("../apps/web/src/routes/api/outputs/[id]/render/+server"),
      slides: await import("../apps/web/src/routes/api/slides/[id]/+server"),
      captions: await import("../apps/web/src/routes/api/captions/[id]/+server"),
      renders: await import("../apps/web/src/routes/api/renders/[id]/+server"),
      renderComplete: await import("../apps/web/src/routes/api/renders/[id]/complete/+server"),
      assets: await import("../apps/web/src/routes/api/assets/[id]/+server"),
      kits: await import("../apps/web/src/routes/api/brand-kits/+server"),
      kit: await import("../apps/web/src/routes/api/brand-kits/[id]/+server"),
      jobs: await import("../apps/web/src/routes/api/jobs/+server"),
      defaults: await import("../apps/web/src/routes/api/templates/[id]/default-config/+server"),
      profiles: await import("../apps/web/src/routes/api/caption-profiles/[id]/+server"),
      monitors: await import("../apps/web/src/routes/api/source-monitors/+server"),
      social: await import("../apps/web/src/routes/api/social/accounts/[id]/+server"),
      settingsAi: await import("../apps/web/src/routes/api/settings/ai/+server"),
      usersApi: await import("../apps/web/src/routes/api/users/+server"),
      workspacesApi: await import("../apps/web/src/routes/api/workspaces/+server"),
      contentPage: await import("../apps/web/src/routes/content/[id]/+page.server"),
      assetsPage: await import("../apps/web/src/routes/assets/+page.server"),
    };
    const { db, schema } = mods.db;
    wsA = await mods.admin.createWorkspace({ name: `Iso A ${token}`, slug: `iso-a-${token}` });
    wsB = await mods.admin.createWorkspace({ name: `Iso B ${token}`, slug: `iso-b-${token}` });
    for (const [key, role] of [["creatorA", "editor"], ["creatorB", "editor"], ["adminB", "editor"]] as const) {
      const user = { id: `usr_iso_${key}_${token}`, username: `iso_${key}_${token}`.slice(0, 64), name: `Iso ${key}`, email: `iso_${key}_${token}@example.invalid`, role, sessionVersion: 1 };
      await db.insert(schema.users).values(user);
      users[key] = user;
    }
    await mods.admin.setMember(wsA.id, users.creatorA.id, "creator");
    await mods.admin.setMember(wsB.id, users.creatorB.id, "creator");
    await mods.admin.setMember(wsB.id, users.adminB.id, "admin");
  });

  afterAll(async () => {
    if (!wsA) return;
    const { db, schema } = mods.db;
    const { eq, inArray } = mods.drizzle;
    for (const workspace of [wsA, wsB]) {
      await mods.engine.contentEngine.deleteAllContent(workspace.id, "test");
      await db.delete(schema.brandKits).where(eq(schema.brandKits.workspaceId, workspace.id));
      await db.delete(schema.captionProfiles).where(eq(schema.captionProfiles.workspaceId, workspace.id));
      await db.delete(schema.auditLogs).where(eq(schema.auditLogs.entityId, workspace.id));
      await db.delete(schema.workspaces).where(eq(schema.workspaces.id, workspace.id));
    }
    await db.delete(schema.users).where(inArray(schema.users.id, Object.values(users).map((user: any) => user.id)));
  });

  test("creators create in their own workspace; the same URL imports in both", async () => {
    const a = await localsFor(users.creatorA, wsA.id);
    const b = await localsFor(users.creatorB, wsB.id);
    // A cookie for a workspace the creator is not in falls back to their own.
    expect((await localsFor(users.creatorA, wsB.id)).workspace.id).toBe(wsA.id);
    const createdA = await call(mods.content, "POST", a, { body: { sourceType: "url", sourceUrl: SAME_URL } });
    const createdB = await call(mods.content, "POST", b, { body: { sourceType: "url", sourceUrl: SAME_URL } });
    expect([createdA.status, createdB.status]).toEqual([201, 201]);
    created.contentA = createdA.body.content.id;
    created.contentB = createdB.body.content.id;
    expect(created.contentA).not.toBe(created.contentB);
    expect(createdA.body.content.workspaceId).toBe(wsA.id);
    expect(createdB.body.content.workspaceId).toBe(wsB.id);
    // Importing it again in A reuses A's content.
    const again = await call(mods.content, "POST", a, { body: { sourceType: "url", sourceUrl: SAME_URL } });
    expect([again.status, again.body.content.id]).toEqual([200, created.contentA]);
  });

  test("lists show only the active workspace", async () => {
    const a = await localsFor(users.creatorA, wsA.id);
    const listed = await call(mods.content, "GET", a, { path: "/api/content?limit=50" });
    const ids = listed.body.contents.map((row: any) => row.id);
    expect(ids).toContain(created.contentA);
    expect(ids).not.toContain(created.contentB);
    expect(listed.body.counts.all).toBe(1);
  });

  test("ids from the other workspace answer 404: content, outputs, slides, captions, renders, assets, brand kits", async () => {
    const { db, schema } = mods.db;
    const a = await localsFor(users.creatorA, wsA.id);
    const b = await localsFor(users.creatorB, wsB.id);
    const adminB = await localsFor(users.adminB, wsB.id);
    // Fixtures in A: a Classic White output, a carousel with a slide, a caption, a render, an asset, a kit.
    const output = await call(mods.contentOutputs, "POST", a, { params: { id: created.contentA }, body: { type: "video", name: "Iso Classic White", templateId: "tmpl_mokultur_white_reels", config: {} } });
    expect(output.status).toBe(201);
    created.outputA = output.body.output.id;
    const carousel = await mods.engine.contentEngine.createOutput({ contentId: created.contentA, type: "carousel", name: "Iso carousel", templateId: "tmpl_mokultur_news_poster_images", config: { imageMode: "single" } });
    created.carouselA = carousel.id;
    const [slide] = await db.select().from(schema.carouselSlides).where(mods.drizzle.eq(schema.carouselSlides.outputId, carousel.id));
    created.slideA = slide.id;
    created.captionA = `cap_iso_${token}`;
    await db.insert(schema.captions).values({ id: created.captionA, contentId: created.contentA, structuredContent: {}, renderedContent: "A" });
    created.assetA = `ast_iso_${token}`;
    await db.insert(schema.mediaAssets).values({ id: created.assetA, contentId: created.contentA, role: "source", type: "image", mimeType: "image/png", storageKey: `content/${created.contentA}/source/iso.png` });
    const kit = await mods.brandKits.brandKitService(mods.brandKits.databaseBrandKitStore(wsA.id)).create({ name: `Iso kit ${token}`, config: (await import("../packages/template-engine/src")).DEFAULT_BRAND_KIT }, users.creatorA.id);
    created.kitA = kit.kit.id;
    const render = await call(mods.outputRender, "POST", a, { params: { id: created.carouselA } });
    expect(render.status).toBe(200);
    created.renderA = render.body.renderId;

    const notFound = async (route: any, method: string, locals: any, id: string, body?: unknown) => (await call(route, method, locals, { params: { id }, body })).status;
    expect(await notFound(mods.contentId, "GET", b, created.contentA)).toBe(404);
    expect(await notFound(mods.contentId, "PATCH", b, created.contentA, { title: "hijack" })).toBe(404);
    expect(await notFound(mods.contentId, "DELETE", b, created.contentA)).toBe(404);
    expect(await notFound(mods.contentOutputs, "POST", b, created.contentA, { type: "video", name: "x" })).toBe(404);
    expect(await notFound(mods.outputs, "GET", b, created.outputA)).toBe(404);
    expect(await notFound(mods.outputs, "PATCH", b, created.outputA, { name: "hijack" })).toBe(404);
    expect(await notFound(mods.outputs, "DELETE", b, created.outputA)).toBe(404);
    expect(await notFound(mods.outputRender, "POST", b, created.carouselA)).toBe(404);
    expect(await notFound(mods.slides, "PATCH", b, created.slideA, { content: {} })).toBe(404);
    expect(await notFound(mods.captions, "PATCH", b, created.captionA, { renderedContent: "hijack" })).toBe(404);
    expect(await notFound(mods.renders, "GET", b, created.renderA)).toBe(404);
    expect(await notFound(mods.assets, "DELETE", b, created.assetA)).toBe(404);
    expect(await notFound(mods.kit, "PATCH", adminB, created.kitA, { name: "hijack" })).toBe(404);
    expect(await notFound(mods.kit, "DELETE", adminB, created.kitA)).toBe(404);
    expect((await pageLoad(mods.contentPage, b, { id: created.contentA })).status).toBe(404);

    // Lists in B never show A's rows.
    const kitsB = await call(mods.kits, "GET", b);
    expect(kitsB.body.kits.map((row: any) => row.id)).not.toContain(created.kitA);
    const kitsA = await call(mods.kits, "GET", a);
    expect(kitsA.body.kits.map((row: any) => row.id)).toContain(created.kitA);
    const assetsB = await pageLoad(mods.assetsPage, b, {}, "/assets");
    expect(assetsB.data.assets.map((row: any) => row.id)).not.toContain(created.assetA);
    const assetsA = await pageLoad(mods.assetsPage, a, {}, "/assets");
    expect(assetsA.data.assets.map((row: any) => row.id)).toContain(created.assetA);
    const jobsB = await call(mods.jobs, "GET", b);
    const jobsA = await call(mods.jobs, "GET", a);
    expect(jobsA.body.jobs.length).toBeGreaterThan(0);
    expect(jobsA.body.jobs.every((job: any) => job.workspaceId === wsA.id)).toBe(true);
    expect(jobsB.body.jobs.every((job: any) => job.workspaceId === wsB.id)).toBe(true);
    expect((await call(mods.jobs, "POST", b, { body: { jobId: jobsA.body.jobs[0].id } })).status).toBe(404);

    // Nothing in A changed.
    const [stillA] = await db.select().from(schema.contents).where(mods.drizzle.eq(schema.contents.id, created.contentA));
    expect(stillA.title).not.toBe("hijack");
    const [stillOutput] = await db.select().from(schema.contentOutputs).where(mods.drizzle.eq(schema.contentOutputs.id, created.outputA));
    expect(stillOutput.name).toBe("Iso Classic White");
  });

  test("an admin saves a template default and takes it back; the other workspace keeps its own", async () => {
    const { db, schema } = mods.db;
    const { and, eq } = mods.drizzle;
    const ID = "tmpl_mokultur_white_reels";
    const adminB = await localsFor(users.adminB, wsB.id);
    const row = async (workspaceId: string) => (await db.select().from(schema.workspaceTemplates).where(and(eq(schema.workspaceTemplates.workspaceId, workspaceId), eq(schema.workspaceTemplates.templateId, ID))))[0];
    const before = await row(wsB.id);
    await db.update(schema.workspaceTemplates).set({ defaultConfig: { headlineSize: 77 } }).where(and(eq(schema.workspaceTemplates.workspaceId, wsA.id), eq(schema.workspaceTemplates.templateId, ID)));
    const saved = await call(mods.defaults, "PATCH", adminB, { params: { id: ID }, body: { config: { headlineSize: 60 } } });
    expect(saved.status).toBe(200);
    expect((await row(wsB.id)).defaultConfig.headlineSize).toBe(60);
    // "Kembalikan default bawaan": the saved default is emptied; name, order and place stay.
    const reset = await call(mods.defaults, "DELETE", adminB, { params: { id: ID } });
    expect(reset.status).toBe(200);
    const after = await row(wsB.id);
    expect(after.defaultConfig).toEqual({});
    expect([after.isEnabled, after.sort, after.displayName]).toEqual([before.isEnabled, before.sort, before.displayName]);
    expect((await row(wsA.id)).defaultConfig).toEqual({ headlineSize: 77 });
    expect((await call(mods.defaults, "DELETE", adminB, { params: { id: "tmpl_does_not_exist" } })).status).toBe(404);
    await db.update(schema.workspaceTemplates).set({ defaultConfig: {} }).where(and(eq(schema.workspaceTemplates.workspaceId, wsA.id), eq(schema.workspaceTemplates.templateId, ID)));
  });

  test("a creator gets 403 on every admin surface", async () => {
    const a = await localsFor(users.creatorA, wsA.id);
    const forbidden = async (route: any, method: string, options: any = {}) => (await call(route, method, a, options)).status;
    expect(await forbidden(mods.defaults, "PATCH", { params: { id: "tmpl_mokultur_white_reels" }, body: { config: { headlineSize: 60 } } })).toBe(403);
    expect(await forbidden(mods.defaults, "DELETE", { params: { id: "tmpl_mokultur_white_reels" } })).toBe(403);
    expect(await forbidden(mods.kits, "POST", { body: { name: "x" } })).toBe(403);
    expect(await forbidden(mods.kit, "PATCH", { params: { id: created.kitA }, body: { name: "x" } })).toBe(403);
    expect(await forbidden(mods.profiles, "PATCH", { params: { id: "cap_prof_mokultur" }, body: { name: "x" } })).toBe(403);
    expect(await forbidden(mods.monitors, "GET")).toBe(403);
    expect(await forbidden(mods.monitors, "POST", { body: { kind: "rss", target: "https://example.com/feed" } })).toBe(403);
    expect(await forbidden(mods.social, "GET", { params: { id: "sa_x" } })).toBe(403);
    expect(await forbidden(mods.settingsAi, "GET")).toBe(403);
    expect(await forbidden(mods.usersApi, "GET")).toBe(403);
    expect(await forbidden(mods.workspacesApi, "GET")).toBe(403);
    expect(await forbidden(mods.workspacesApi, "POST", { body: { name: "x" } })).toBe(403);
    expect(await forbidden(mods.content, "DELETE")).toBe(403);
    // Still there after the refused delete-all.
    expect((await call(mods.contentId, "GET", a, { params: { id: created.contentA } })).status).toBe(200);
  });

  test("a creator edits (including the Classic White drag), renders and downloads", async () => {
    const { db, schema } = mods.db;
    const { eq } = mods.drizzle;
    const a = await localsFor(users.creatorA, wsA.id);
    // Drag and resize in the Classic White editor save element offsets and the source scale.
    const [before] = await db.select().from(schema.contentOutputs).where(eq(schema.contentOutputs.id, created.outputA));
    const dragged = { ...before.config, headline: "Digeser", headlineOffsetX: 24, headlineOffsetY: -40, logoOffsetX: 12, sourceScale: 1.1 };
    const saved = await call(mods.outputs, "PATCH", a, { params: { id: created.outputA }, body: { config: dragged } });
    expect(saved.status).toBe(200);
    expect(saved.body.output.config).toMatchObject({ headlineOffsetX: 24, headlineOffsetY: -40, logoOffsetX: 12, sourceScale: 1.1, headline: "Digeser" });
    const slide = await call(mods.slides, "PATCH", a, { params: { id: created.slideA }, body: { content: { title: "Judul baru" } } });
    expect(slide.status).toBe(200);
    expect(await call(mods.contentId, "PATCH", a, { params: { id: created.contentA }, body: { title: "Judul konten" } })).toMatchObject({ status: 200 });

    // Render (client render of the carousel), upload the PNG, complete, then download it.
    const render = await call(mods.outputRender, "POST", a, { params: { id: created.carouselA } });
    expect(render.status).toBe(200);
    const renderId = render.body.renderId;
    const upload = await call(mods.renders, "POST", a, { params: { id: renderId }, body: PNG, headers: { "content-type": "image/png", "x-artifact-kind": "slide", "x-artifact-position": "1", "content-length": String(PNG.length) } });
    expect(upload.status).toBe(200);
    const done = await call(mods.renderComplete, "POST", a, { params: { id: renderId } });
    expect(done.status).toBe(200);
    const output = await call(mods.outputs, "GET", a, { params: { id: created.carouselA } });
    expect(output.body.output.status).toBe("rendered");
    const file = output.body.renderedAssets[0];
    expect(file.mimeType).toBe("image/png");
    const storage = await import("../apps/web/src/routes/api/storage/[...path]/+server");
    const download = await storage.GET({ params: { path: file.storageKey }, request: new Request(`${ORIGIN}/api/storage/${file.storageKey}?download=1&filename=slide.png`) } as any);
    expect(download.status).toBe(200);
    expect(download.headers.get("content-disposition")).toContain("attachment");
    expect(new Uint8Array(await download.arrayBuffer()).slice(0, 4)).toEqual(PNG.slice(0, 4));

    // A video render queues the server job in the creator's workspace.
    const video = await call(mods.outputRender, "POST", a, { params: { id: created.outputA } });
    expect(video.body.mode).toBe("server");
    const [job] = await db.select().from(schema.jobs).where(eq(schema.jobs.id, video.body.jobId));
    expect(job.workspaceId).toBe(wsA.id);
    await db.delete(schema.jobs).where(eq(schema.jobs.id, video.body.jobId));
  });
});
