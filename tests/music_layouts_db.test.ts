import { afterAll, beforeAll, describe, expect, test } from "bun:test";
import { dbTestsAllowed } from "./helpers/db-guard";

/**
 * Music layouts against a real database (preview/test only, after migration 0018):
 *   RUN_MUSIC_LAYOUT_DB_TESTS=1 bun --env-file=.env.preview test tests/music_layouts_db.test.ts
 * - 0018 put the five templates in the bank, enabled for Mokultur under its display names;
 * - an output is created with a layout (template defaults + brand accent), its config is checked
 *   on save (credit kept, bad values refused, a newer lyrics result kept), and the lyrics API
 *   accepts it as a Music output.
 * Everything created is removed afterwards.
 */
const allowed = dbTestsAllowed("RUN_MUSIC_LAYOUT_DB_TESTS");
const token = `${Date.now().toString(36)}${Math.random().toString(36).slice(2, 6)}`;
const ORIGIN = "http://localhost";
const IDS = ["tmpl_music_now_playing", "tmpl_music_big_lyrics", "tmpl_music_vinyl", "tmpl_music_anime_credit", "tmpl_music_lyric_meaning"];
let mods: Record<string, any> = {};
let user: any;
let contentId = "";

async function call(route: any, method: string, locals: any, params: Record<string, string>, body?: unknown) {
  const request = new Request(new URL("/x", ORIGIN), { method, headers: { origin: ORIGIN, "content-type": "application/json" }, ...(body === undefined ? {} : { body: JSON.stringify(body) }) });
  try {
    const response: Response = await route[method]({ locals, params, request, url: new URL("/x", ORIGIN), cookies: { get: () => undefined, set() {}, delete() {} } });
    return { status: response.status, body: await response.clone().json().catch(() => null) };
  } catch (error: any) {
    if (typeof error?.status === "number") return { status: error.status, body: error.body ?? null };
    throw error;
  }
}

describe.skipIf(!allowed)("music layouts (database)", () => {
  beforeAll(async () => {
    mods = {
      db: await import("../packages/database/src"),
      drizzle: await import("drizzle-orm"),
      engine: await import("../packages/content-engine/src"),
      workspace: await import("../apps/web/src/lib/server/workspace"),
      outputs: await import("../apps/web/src/routes/api/content/[id]/outputs/+server"),
      output: await import("../apps/web/src/routes/api/outputs/[id]/+server"),
      lyrics: await import("../apps/web/src/routes/api/outputs/[id]/lyrics/+server"),
    };
    const { db, schema } = mods.db;
    user = { id: `usr_ml_${token}`, username: `ml_${token}`, name: "Music Layout Test", email: `ml_${token}@example.invalid`, role: "admin", sessionVersion: 1 };
    await db.insert(schema.users).values(user);
  });
  afterAll(async () => {
    if (!mods.db) return;
    const { db, schema } = mods.db;
    const { eq } = mods.drizzle;
    if (contentId) {
      await db.delete(schema.contentOutputs).where(eq(schema.contentOutputs.contentId, contentId)).catch(() => undefined);
      await db.delete(schema.contents).where(eq(schema.contents.id, contentId)).catch(() => undefined);
    }
    if (user) await db.delete(schema.users).where(eq(schema.users.id, user.id)).catch(() => undefined);
  });

  test("0018: the five layouts are in the bank and enabled for Mokultur", async () => {
    const templates = await mods.engine.listWorkspaceTemplates("ws_mokultur");
    const rows = templates.filter((row: any) => IDS.includes(row.id));
    expect(rows.map((row: any) => [row.id, row.displayName, Boolean(row.isEnabled && row.bankActive)]).sort()).toEqual([
      ["tmpl_music_anime_credit", "Mokultur Music · Anime OP", true], ["tmpl_music_big_lyrics", "Mokultur Music · Lirik Besar", true],
      ["tmpl_music_lyric_meaning", "Mokultur Music · Arti Lirik", true], ["tmpl_music_now_playing", "Mokultur Music · Now Playing", true],
      ["tmpl_music_vinyl", "Mokultur Music · Vinyl", true],
    ]);
    for (const id of IDS) expect(await mods.engine.isTemplateEnabledInWorkspace("ws_mokultur", id)).toBe(true);
  });

  test("an Anime Credit output: created, validated on save, accepted by the lyrics API", async () => {
    const resolved = await mods.workspace.resolveWorkspace(user, "ws_mokultur");
    const locals = { user, workspace: resolved.workspace, membership: resolved.membership, workspaces: resolved.workspaces };
    const { content } = await mods.engine.contentEngine.createContent({ workspaceId: "ws_mokultur", sourceType: "text", sourceKey: `text:music-layout-${token}`, sourceText: "Lagu.", context: "Lagu.", createdBy: user.id, enqueueProcessing: false });
    contentId = content.id;
    const created = await call(mods.outputs, "POST", locals, { id: content.id }, { type: "video", name: "Anime OP", templateId: "tmpl_music_anime_credit", config: { layoutStyle: "music-anime-credit", songTitle: "Fatima", seriesName: "Steins;Gate 0" } });
    expect(created.status).toBe(201);
    const output = created.body.output;
    expect([output.templateId, output.config.layoutStyle, output.config.accentColor, output.config.lyricsFontFamily, output.config.seriesName]).toEqual(["tmpl_music_anime_credit", "music-anime-credit", "#F1FF32", "Noto Serif JP", "Steins;Gate 0"]);
    const bad = await call(mods.output, "PATCH", locals, { id: output.id }, { config: { ...output.config, tategakiSize: 999 } });
    expect(bad.status).toBe(400);
    const ok = await call(mods.output, "PATCH", locals, { id: output.id }, { config: { ...output.config, creditLine: "© Label · Lirik: LRCLIB", creditX: 120 } });
    expect(ok.status).toBe(200);
    // A newer lyrics result written by the job wins over the editor's stale copy.
    const { db, schema } = mods.db;
    const { eq } = mods.drizzle;
    const [row] = await db.select().from(schema.contentOutputs).where(eq(schema.contentOutputs.id, output.id));
    const server = { status: "ready", requestId: "r1", lines: [{ start: 0, end: 1, text: "この世界は非現実" }], updatedAt: "2026-10-14T10:00:10.000Z" };
    await db.update(schema.contentOutputs).set({ config: { ...row.config, lyrics: server } }).where(eq(schema.contentOutputs.id, output.id));
    const stale = await call(mods.output, "PATCH", locals, { id: output.id }, { config: { ...row.config, lyrics: { status: "pending", requestId: "r1", lines: [], updatedAt: "2026-10-14T10:00:00.000Z" }, creditX: 130 } });
    expect(stale.status).toBe(200);
    const [after] = await db.select().from(schema.contentOutputs).where(eq(schema.contentOutputs.id, output.id));
    expect([after.config.lyrics.lines.length, after.config.creditX, after.config.creditLine]).toEqual([1, 130, "© Label · Lirik: LRCLIB"]);
    const lyrics = await call(mods.lyrics, "GET", locals, { id: output.id });
    expect(lyrics.status).toBe(200);
    expect(lyrics.body.lyrics.lines[0].text).toBe("この世界は非現実");
  });
});
