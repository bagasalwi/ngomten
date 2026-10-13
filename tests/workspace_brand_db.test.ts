import { afterAll, beforeAll, describe, expect, test } from "bun:test";
import { createHash } from "node:crypto";
import { dbTestsAllowed } from "./helpers/db-guard";
import captionBaseline from "./fixtures/mokultur_caption_prompt_baseline.json";
import renderBaseline from "./fixtures/mokultur_brand_baseline.json";

/**
 * Phase 3 against a real database (preview/test only, after migration 0017):
 *   RUN_WORKSPACE_DB_TESTS=1 bun --env-file=.env.preview test tests/workspace_brand_db.test.ts
 * - 0017 gave Mokultur its old identity: brand, caption prompt (byte for byte), every template;
 *   rendering with the brand read from the database reproduces all 962 baseline hashes;
 * - a new workspace starts with an empty brand, the starter caption profile and the default set;
 * - brand and caption profiles are workspace-admin only; uploads are stored per workspace;
 * - caption generation sends the content's workspace profile (AI call mocked);
 * - template bank: creators see only enabled templates, a workspace admin adds one from the bank,
 *   the App Admin switches one off for everyone; the bank is App Admin only.
 * Everything created is removed afterwards; the bank flag is restored.
 */
const allowed = dbTestsAllowed("RUN_WORKSPACE_DB_TESTS");
const token = `${Date.now().toString(36)}${Math.random().toString(36).slice(2, 6)}`;
const ORIGIN = "http://localhost";
const REELS_CARD = "tmpl_mokultur_reels_card";
const SVG = (text: string) => `<svg xmlns="http://www.w3.org/2000/svg" width="400" height="120"><rect width="400" height="120" fill="#5B21B6"/><text x="200" y="78" font-size="48" text-anchor="middle" fill="#fff">${text}</text></svg>`;
const sha256 = (value: string) => createHash("sha256").update(value).digest("hex");

let mods: Record<string, any> = {};
let wsA: any, wsB: any;
const users: Record<string, any> = {};
const createdContents: string[] = [];
const storageKeys: string[] = [];

async function localsFor(user: any, workspaceId: string) {
  const resolved = await mods.workspace.resolveWorkspace(user, workspaceId);
  return { user, workspace: resolved.workspace, membership: resolved.membership, workspaces: resolved.workspaces };
}
async function call(route: any, method: string, locals: any, { params = {}, body, path = "/x" }: { params?: Record<string, string>; body?: unknown; path?: string } = {}) {
  const url = new URL(path, ORIGIN);
  const isForm = body instanceof FormData;
  const request = new Request(url, {
    method,
    headers: { origin: ORIGIN, ...(isForm ? {} : { "content-type": "application/json" }) },
    ...(body === undefined ? {} : { body: isForm ? body : JSON.stringify(body) }),
  });
  try {
    const response: Response = await route[method]({ locals, params, request, url, cookies: { get: () => undefined, set() {}, delete() {} } });
    return { status: response.status, body: await response.clone().json().catch(() => null) };
  } catch (error: any) {
    if (typeof error?.status === "number") return { status: error.status, body: error.body ?? null, location: error.location };
    throw error;
  }
}
async function pageLoad(page: any, locals: any, path = "/x") {
  try {
    return { status: 200, data: await page.load({ locals, params: {}, url: new URL(path, ORIGIN) }) };
  } catch (error: any) {
    if (typeof error?.status === "number") return { status: error.status, location: error.location, data: null };
    throw error;
  }
}
/** Runs `run` with the AI provider mocked; returns the chat request bodies it sent. */
async function captureAi(reply: string, run: () => Promise<unknown>) {
  const original = globalThis.fetch;
  const bodies: any[] = [];
  globalThis.fetch = (async (url: any, init?: any) => {
    if (String(url).endsWith("/chat/completions")) {
      bodies.push(JSON.parse(String(init?.body)));
      return new Response(JSON.stringify({ choices: [{ message: { content: reply } }] }), { status: 200, headers: { "content-type": "application/json" } });
    }
    return new Response(JSON.stringify({ data: [], results: [] }), { status: 200, headers: { "content-type": "application/json" } });
  }) as typeof fetch;
  try { await run(); } finally { globalThis.fetch = original; }
  return bodies;
}

describe.skipIf(!allowed)("workspace brand, caption style and template bank (database)", () => {
  beforeAll(async () => {
    mods = {
      db: await import("../packages/database/src"),
      drizzle: await import("drizzle-orm"),
      engine: await import("../packages/content-engine/src"),
      templates: await import("../packages/template-engine/src"),
      captions: await import("../packages/caption-engine/src"),
      storage: await import("../packages/storage/src"),
      workspace: await import("../apps/web/src/lib/server/workspace"),
      admin: await import("../apps/web/src/lib/server/workspace-admin"),
      brandApi: await import("../apps/web/src/routes/api/brand/+server"),
      upload: await import("../apps/web/src/routes/api/branding/upload/+server"),
      profileApi: await import("../apps/web/src/routes/api/caption-profiles/[id]/+server"),
      profilesApi: await import("../apps/web/src/routes/api/caption-profiles/+server"),
      captionsApi: await import("../apps/web/src/routes/api/content/[id]/captions/+server"),
      contentApi: await import("../apps/web/src/routes/api/content/+server"),
      contentOutputs: await import("../apps/web/src/routes/api/content/[id]/outputs/+server"),
      enabledApi: await import("../apps/web/src/routes/api/templates/[id]/enabled/+server"),
      templateApi: await import("../apps/web/src/routes/api/templates/[id]/+server"),
      orderApi: await import("../apps/web/src/routes/api/templates/order/+server"),
      bankApi: await import("../apps/web/src/routes/api/template-bank/+server"),
      bankItemApi: await import("../apps/web/src/routes/api/template-bank/[id]/+server"),
      newPage: await import("../apps/web/src/routes/content/new/+page.server"),
      templatesPage: await import("../apps/web/src/routes/templates/+page.server"),
      bankPage: await import("../apps/web/src/routes/template-bank/+page.server"),
      brandPage: await import("../apps/web/src/routes/brand/+page.server"),
      layout: await import("../apps/web/src/routes/+layout.server"),
    };
    const { db, schema } = mods.db;
    wsA = await mods.admin.createWorkspace({ name: `Seputar Test ${token}`, slug: `seputar-${token}` });
    wsB = await mods.admin.createWorkspace({ name: `Kosong Test ${token}`, slug: `kosong-${token}` });
    for (const [key, role] of [["appAdmin", "admin"], ["adminA", "editor"], ["creatorA", "editor"]] as const) {
      const user = { id: `usr_brand_${key}_${token}`, username: `brand_${key}_${token}`.slice(0, 64), name: `Brand ${key}`, email: `brand_${key}_${token}@example.invalid`, role, sessionVersion: 1 };
      await db.insert(schema.users).values(user);
      users[key] = user;
    }
    await mods.admin.setMember(wsA.id, users.adminA.id, "admin");
    await mods.admin.setMember(wsA.id, users.creatorA.id, "creator");
  });

  afterAll(async () => {
    if (!wsA) return;
    const { db, schema } = mods.db;
    const { eq, inArray } = mods.drizzle;
    // The bank flag this test switched off comes back on, whatever happened.
    await db.update(schema.templates).set({ isActive: true }).where(eq(schema.templates.id, REELS_CARD));
    for (const id of createdContents) await mods.engine.contentEngine.deleteContent?.(id, "test").catch(() => undefined);
    if (createdContents.length) await db.delete(schema.contents).where(inArray(schema.contents.id, createdContents)).catch(() => undefined);
    for (const workspace of [wsA, wsB]) await mods.admin.deleteWorkspace(workspace.id, "test");
    await db.delete(schema.users).where(inArray(schema.users.id, Object.values(users).map((user: any) => user.id)));
    const storage = mods.storage.getStorageProvider();
    for (const key of storageKeys) await storage.delete?.(key).catch(() => undefined);
  });

  test("0017 gave Mokultur its identity: brand, caption prompt byte for byte, every template", async () => {
    const { mokulturBrandFromMigration } = await import("./helpers/mokultur-brand");
    const brand = await mods.engine.workspaceBrand("ws_mokultur");
    expect(brand).toEqual(mokulturBrandFromMigration());

    // The prompt production sent before 0017: ai_config.systemPrompt when set, else the code default.
    const { profile, profileRow } = await mods.engine.workspaceCaptionProfile("ws_mokultur");
    expect(profileRow.id).toBe("cap_prof_mokultur");
    const settings = (await mods.db.db.select().from(mods.db.schema.appSettings).where(mods.drizzle.eq(mods.db.schema.appSettings.key, "ai_config")))[0];
    const legacy = settings?.value?.systemPrompt;
    const assembled = mods.captions.assembleCaptionSystemPrompt(profile);
    if (typeof legacy === "string" && legacy) expect(assembled).toBe(legacy);
    else expect(sha256(assembled)).toBe(captionBaseline.defaultPrompt.systemSha256);
    expect(profile.disclaimer).toBe("This content is for informational and entertainment purposes only.");
    expect(profile.trigger).toBe("MOKULTUR CAPTION");

    const templates = await mods.engine.listWorkspaceTemplates("ws_mokultur");
    expect(templates.length).toBeGreaterThanOrEqual(21);
    expect(templates.every((template: any) => template.isEnabled)).toBe(true);
    // Neutral bank names; Mokultur keeps its old names as display names.
    const classic = templates.find((template: any) => template.id === "tmpl_mokultur_white_reels");
    expect(classic.bankName).toBe("Classic White (Reels)");
    expect(classic.name).toBe("Mokultur Classic White Reels (1080x1920)");
  });

  test("rendering with Mokultur's brand from the database reproduces every baseline hash", async () => {
    const { renderAll } = await import("./helpers/record-mokultur-baseline");
    const rendered = await renderAll(await mods.engine.workspaceBrand("ws_mokultur"), mods.storage.getStorageProvider());
    const expected = (renderBaseline as any).cases as Record<string, { sha256: string }>;
    expect(Object.entries(expected).filter(([name, { sha256: hash }]) => sha256(rendered[name]) !== hash).map(([name]) => name)).toEqual([]);
  });

  test("a new workspace: empty brand, starter caption profile, the default template set", async () => {
    const row = await mods.db.getWorkspaceBrandRow(wsB.id);
    expect(row.brand).toBeNull();
    expect(mods.templates.brandGaps(await mods.engine.workspaceBrand(wsB.id))).toEqual(["logo utama", "akun media sosial"]);
    const { profile, profileRow } = await mods.engine.workspaceCaptionProfile(wsB.id);
    expect(profileRow?.isActive).toBe(true);
    expect(profile.systemPrompt).toBe(mods.captions.STARTER_CAPTION_PROFILE.systemPrompt);
    expect(JSON.stringify(profile).toLowerCase()).not.toMatch(/mokultur|ngobrolin/);
    const enabled = (await mods.engine.listWorkspaceTemplates(wsB.id)).filter((template: any) => template.isActive).map((template: any) => template.id);
    expect(enabled).toEqual([...mods.admin.DEFAULT_WORKSPACE_TEMPLATE_IDS]);
  });

  test("brand: workspace admins only; uploads are stored per workspace; members read it", async () => {
    const admin = await localsFor(users.adminA, wsA.id);
    const creator = await localsFor(users.creatorA, wsA.id);
    expect((await call(mods.brandApi, "PUT", creator, { body: { brand: { instagram: "@x" } } })).status).toBe(403);
    expect((await pageLoad(mods.brandPage, creator)).status).toBe(303);

    const uploadLogo = async (text: string, category: string) => {
      const form = new FormData();
      form.append("file", new File([SVG(text)], `${category}.svg`, { type: "image/svg+xml" }));
      form.append("category", category);
      const result = await call(mods.upload, "POST", admin, { body: form });
      expect(result.status).toBe(200);
      expect(result.body.storageKey.startsWith(`branding/${wsA.id}/`)).toBe(true);
      storageKeys.push(result.body.storageKey);
      return `/api/storage/${result.body.storageKey}`;
    };
    const primaryLogoUrl = await uploadLogo("SEPUTAR", "logo");
    const secondaryLogoUrl = await uploadLogo("OTAKU", "logo-second");

    expect((await call(mods.brandApi, "PUT", admin, { body: { brand: { primaryLogoUrl: "https://evil.example/logo.png" } } })).status).toBe(400);
    const saved = await call(mods.brandApi, "PUT", admin, { body: { brand: {
      primaryLogoUrl, secondaryLogoUrl, primaryLogoName: "Seputar", secondaryLogoName: "Otaku", instagram: "@seputar.test", website: "seputar.test",
      tiktok: "@seputar.tt", watermark: "SEPUTAR", tagline: "SEPUTAR NEWS", byline: "Redaksi Seputar", category: "Otaku Update", accent: "#db2777",
    } } });
    expect(saved.status).toBe(200);
    expect(saved.body.brand).toMatchObject({ primaryLogoUrl, instagram: "@seputar.test", accent: "#DB2777", name: wsA.name });
    expect((await call(mods.brandApi, "GET", creator)).body.brand.watermark).toBe("SEPUTAR");
    expect((await pageLoad(mods.layout, creator)).data.brand.tagline).toBe("SEPUTAR NEWS");
    // Another workspace never sees it.
    expect((await mods.engine.workspaceBrand(wsB.id)).watermark).toBe("");
  });

  test("captions: profiles are workspace-admin only and generation sends the content's workspace profile", async () => {
    const admin = await localsFor(users.adminA, wsA.id);
    const creator = await localsFor(users.creatorA, wsA.id);
    const appAdminMokultur = await localsFor(users.appAdmin, "ws_mokultur");
    if (!process.env.AI_API_KEY) process.env.AI_API_KEY = "test-key";
    const { profileRow } = await mods.engine.workspaceCaptionProfile(wsA.id);
    expect((await call(mods.profileApi, "PATCH", creator, { params: { id: profileRow.id }, body: { name: "x" } })).status).toBe(403);
    expect((await call(mods.profilesApi, "POST", creator)).status).toBe(403);
    // A profile of another workspace is not found.
    expect((await call(mods.profileApi, "PATCH", admin, { params: { id: "cap_prof_mokultur" }, body: { name: "x" } })).status).toBe(404);
    const updated = await call(mods.profileApi, "PATCH", admin, { params: { id: profileRow.id }, body: {
      systemPrompt: "Kamu editor Seputar. Tutup dengan:\n{{disclaimer}}", disclaimer: "Penafian Seputar.", language: "id",
    } });
    expect(updated.status).toBe(200);
    expect(updated.body.profile.version).toBe(profileRow.version + 1);

    const { content } = await mods.engine.contentEngine.createContent({ workspaceId: wsA.id, sourceType: "text", sourceKey: `text:brand-${token}`, sourceText: "Anime baru diumumkan.", context: "Anime baru diumumkan untuk 2027.", createdBy: users.creatorA.id, enqueueProcessing: false });
    createdContents.push(content.id);
    const reply = "## Judul\n\nPembuka yang cukup panjang.\n\nIsi berita.\n\nAnime/Film: Judul\nStudio: Studio\nGenre/Status: Anime\nRelease: 2027\n\nApa pendapatmu?\n\nPenafian Seputar.\n\n#anime #baru";
    let caption: any;
    const bodies = await captureAi(reply, async () => { caption = await call(mods.captionsApi, "POST", creator, { params: { id: content.id }, body: { context: "Anime baru diumumkan untuk 2027." } }); });
    expect(caption.status).toBe(201);
    expect(bodies[0].messages[0].content).toBe(mods.captions.assembleCaptionSystemPrompt({ ...updated.body.profile }));
    expect(bodies[0].messages[0].content).toContain("Penafian Seputar.");
    expect(bodies[0].messages[0].content).not.toMatch(/mokultur/i);
    expect(caption.body.caption.profileId).toBe(profileRow.id);
    expect(caption.body.caption.profileVersion).toBe(profileRow.version + 1);
    expect(caption.body.caption.structuredContent.disclaimer).toBe("Penafian Seputar.");
    expect(caption.body.caption.structuredContent.hashtags).toContain(`#seputar${token}`);
    expect(caption.body.caption.generationMetadata.category.startsWith("Otaku Update")).toBe(true);

    // Mokultur: the exact prompt production sent before 0017.
    const { content: mokultur } = await mods.engine.contentEngine.createContent({ workspaceId: "ws_mokultur", sourceType: "text", sourceKey: `text:brand-mokultur-${token}`, sourceText: "Anime baru.", context: "Anime baru.", createdBy: users.appAdmin.id, enqueueProcessing: false });
    createdContents.push(mokultur.id);
    let mokulturCaption: any;
    const mokulturBodies = await captureAi(reply.replace("Penafian Seputar.", "This content is for informational and entertainment purposes only."), async () => {
      mokulturCaption = await call(mods.captionsApi, "POST", appAdminMokultur, { params: { id: mokultur.id }, body: { context: "Anime baru." } });
    });
    expect(mokulturCaption.status).toBe(201);
    const settings = (await mods.db.db.select().from(mods.db.schema.appSettings).where(mods.drizzle.eq(mods.db.schema.appSettings.key, "ai_config")))[0];
    const legacy = settings?.value?.systemPrompt;
    if (typeof legacy === "string" && legacy) expect(mokulturBodies[0].messages[0].content).toBe(legacy);
    else expect(sha256(mokulturBodies[0].messages[0].content)).toBe(captionBaseline.defaultPrompt.systemSha256);
    expect(mokulturCaption.body.caption.profileId).toBe("cap_prof_mokultur");
    expect(mokulturCaption.body.caption.structuredContent.hashtags).toContain("#mokultur");
  });

  test("template bank: creators see only enabled templates; admins add from the bank; the App Admin switches one off", async () => {
    const admin = await localsFor(users.adminA, wsA.id);
    const creator = await localsFor(users.creatorA, wsA.id);
    const appAdmin = await localsFor(users.appAdmin, wsA.id);
    const offered = async () => (await pageLoad(mods.newPage, creator)).data.workspaceTemplates.filter((row: any) => row.isActive).map((row: any) => row.id);
    expect(await offered()).toEqual([...mods.admin.DEFAULT_WORKSPACE_TEMPLATE_IDS]);
    const link = { sourceType: "url", sourceUrl: `https://www.youtube.com/watch?v=bank${token.slice(0, 6)}` };
    expect((await call(mods.contentApi, "POST", creator, { body: { ...link, outputs: [{ format: "video", templateId: REELS_CARD }] } })).status).toBe(400);

    const { content } = await mods.engine.contentEngine.createContent({ workspaceId: wsA.id, sourceType: "text", sourceKey: `text:bank-${token}`, sourceText: "Isi.", context: "Isi.", createdBy: users.creatorA.id, enqueueProcessing: false });
    createdContents.push(content.id);
    const addReels = () => call(mods.contentOutputs, "POST", creator, { params: { id: content.id }, body: { type: "video", name: "Reels", templateId: REELS_CARD, config: {} } });
    expect((await addReels()).status).toBe(400);

    // Creators cannot change the workspace's templates; the bank is App Admin only.
    expect((await call(mods.enabledApi, "PATCH", creator, { params: { id: REELS_CARD }, body: { isEnabled: true } })).status).toBe(403);
    expect((await pageLoad(mods.templatesPage, creator)).status).toBe(303);
    expect((await call(mods.bankApi, "GET", creator)).status).toBe(403);
    expect((await call(mods.bankApi, "GET", admin)).status).toBe(403);
    expect((await call(mods.bankItemApi, "PATCH", admin, { params: { id: REELS_CARD }, body: { isActive: false } })).status).toBe(403);
    expect((await pageLoad(mods.bankPage, admin)).status).toBe(303);

    // "Tambah dari bank".
    expect((await call(mods.enabledApi, "PATCH", admin, { params: { id: REELS_CARD }, body: { isEnabled: true } })).status).toBe(200);
    expect(await offered()).toEqual([...mods.admin.DEFAULT_WORKSPACE_TEMPLATE_IDS, REELS_CARD]);
    expect((await addReels()).status).toBe(201);
    // Order and the workspace's own name.
    const order = [REELS_CARD, ...mods.admin.DEFAULT_WORKSPACE_TEMPLATE_IDS];
    expect((await call(mods.orderApi, "PUT", admin, { body: { templateIds: order } })).status).toBe(200);
    expect((await call(mods.templateApi, "PATCH", admin, { params: { id: REELS_CARD }, body: { displayName: "Reels Seputar" } })).status).toBe(200);
    const listed = (await pageLoad(mods.newPage, creator)).data.workspaceTemplates.filter((row: any) => row.isActive);
    expect(listed.map((row: any) => row.id)).toEqual(order);
    expect(listed[0].name).toBe("Reels Seputar");

    // The App Admin switches it off in the bank: no workspace can choose it any more.
    const bank = await call(mods.bankApi, "GET", appAdmin);
    expect(bank.status).toBe(200);
    expect(bank.body.templates.find((row: any) => row.id === REELS_CARD).workspaceCount).toBeGreaterThanOrEqual(2);
    try {
      expect((await call(mods.bankItemApi, "PATCH", appAdmin, { params: { id: REELS_CARD }, body: { isActive: false } })).status).toBe(200);
      expect(await offered()).not.toContain(REELS_CARD);
      expect((await addReels()).status).toBe(400);
      expect((await call(mods.enabledApi, "PATCH", admin, { params: { id: REELS_CARD }, body: { isEnabled: true } })).status).toBe(409);
      expect((await call(mods.contentApi, "POST", creator, { body: { ...link, outputs: [{ format: "video", templateId: REELS_CARD }] } })).status).toBe(400);
    } finally {
      expect((await call(mods.bankItemApi, "PATCH", appAdmin, { params: { id: REELS_CARD }, body: { isActive: true } })).status).toBe(200);
    }
    // Removing it from the workspace hides it again.
    expect((await call(mods.enabledApi, "PATCH", admin, { params: { id: REELS_CARD }, body: { isEnabled: false } })).status).toBe(200);
    expect(await offered()).toEqual([...mods.admin.DEFAULT_WORKSPACE_TEMPLATE_IDS]);
  });
});
