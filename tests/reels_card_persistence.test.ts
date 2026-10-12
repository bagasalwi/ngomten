import { dbTestsAllowed } from "./helpers/db-guard";
import { expect, test } from "bun:test";

// Explicit opt-in: this test creates and removes only its own database fixtures.
test.skipIf(!dbTestsAllowed("RUN_REELS_DB_TESTS"))("Reels output creation and API saves persist config and reject invalid timing", async () => {
  const { db, schema } = await import("../packages/database/src");
  const { eq } = await import("drizzle-orm");
  const { contentEngine } = await import("../packages/content-engine/src");
  const { PATCH } = await import("../apps/web/src/routes/api/outputs/[id]/+server");
  const { POST } = await import("../apps/web/src/routes/api/content/[id]/outputs/+server");
  const id = `reels_validation_${Date.now()}`;
  let outputId = "";
  await db.insert(schema.contents).values({ id, sourceKey: id, title: "Reels validation fixture", sourceType: "text" });
  try {
    const output = await contentEngine.createOutput({ contentId: id, type: "video", name: "Reels validation", templateId: "tmpl_mokultur_reels_card", config: { headline: "Fixture headline" } });
    outputId = output.id;
    expect(output.config.cardStartSeconds).toBe(0);
    expect(output.config.cardDurationSeconds).toBe(5);
    expect(output.templateVersion).toBeGreaterThanOrEqual(1);
    const patch = (config: unknown) => PATCH({ params: { id: outputId }, request: new Request("http://localhost/api/outputs/test", { method: "PATCH", body: JSON.stringify({ config, templateId: output.templateId }) }) } as any);
    const response = await patch({ ...output.config, cardStartSeconds: 2, cardDurationSeconds: null, cardBg: "#FFEECC", logoOpacity: .7 });
    expect(response.status).toBe(200);
    const invalid = await patch({ ...output.config, cardDurationSeconds: -1 });
    expect(invalid.status).toBe(400);
    const [saved] = await db.select().from(schema.contentOutputs).where(eq(schema.contentOutputs.id, outputId));
    expect(saved.config.cardStartSeconds).toBe(2);
    expect(saved.config.cardDurationSeconds).toBeNull();
    expect(saved.config.cardBg).toBe("#FFEECC");
    expect(saved.config.logoOpacity).toBe(.7);
    const createInvalid = await POST({ params: { id }, request: new Request("http://localhost/api/content/test/outputs", { method: "POST", body: JSON.stringify({ type: "video", name: "Invalid fixture", templateId: output.templateId, config: { cardStartSeconds: "5" } }) }) } as any);
    expect(createInvalid.status).toBe(400);
  } finally {
    if (outputId) {
      await db.delete(schema.auditLogs).where(eq(schema.auditLogs.entityId, outputId));
      await db.delete(schema.contentOutputs).where(eq(schema.contentOutputs.id, outputId));
    }
    await db.delete(schema.contents).where(eq(schema.contents.id, id));
  }
});

test.skipIf(!dbTestsAllowed("RUN_REELS_DB_TESTS"))("shared defaults remain admin-only, versioned, and free of output content", async () => {
  const { db, schema } = await import("../packages/database/src");
  const { eq } = await import("drizzle-orm");
  const { REELS_CARD_DEFAULTS } = await import("../packages/template-engine/src");
  const { PATCH } = await import("../apps/web/src/routes/api/templates/[id]/default-config/+server");
  const id = `reels_defaults_validation_${Date.now()}`;
  const user = { id, username: id, name: "Validation fixture", email: `${id}@example.invalid`, role: "editor", sessionVersion: 1 };
  await db.insert(schema.users).values(user);
  await db.insert(schema.templates).values({ id, slug: id, name: "Disposable Reels defaults fixture", type: "video", renderer: "html", defaultConfig: REELS_CARD_DEFAULTS, schema: {} });
  const update = (authenticated: boolean, config: Record<string, unknown>) => PATCH({ params: { id }, locals: { user: authenticated ? user : null }, url: new URL("http://localhost/api/templates/test/default-config"), request: new Request("http://localhost/api/templates/test/default-config", { method: "PATCH", headers: { origin: "http://localhost" }, body: JSON.stringify({ config }) }) } as any);
  try {
    expect((await update(false, REELS_CARD_DEFAULTS)).status).toBe(401);
    expect((await update(true, REELS_CARD_DEFAULTS)).status).toBe(403);
    await db.update(schema.users).set({ role: "admin" }).where(eq(schema.users.id, id));
    expect((await update(true, { ...REELS_CARD_DEFAULTS, cardDurationSeconds: -1 })).status).toBe(400);
    const response = await update(true, { ...REELS_CARD_DEFAULTS, cardDurationSeconds: 7, headline: "Do not save this copy", mediaAssetId: "private-asset" });
    expect(response.status).toBe(200);
    const [saved] = await db.select().from(schema.templates).where(eq(schema.templates.id, id));
    expect(saved.version).toBe(2);
    expect(saved.defaultConfig.cardDurationSeconds).toBe(7);
    expect(saved.defaultConfig.headline).toBeUndefined();
    expect(saved.defaultConfig.mediaAssetId).toBeUndefined();
  } finally {
    await db.delete(schema.templates).where(eq(schema.templates.id, id));
    await db.delete(schema.users).where(eq(schema.users.id, id));
  }
});
