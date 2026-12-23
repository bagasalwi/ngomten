import { beforeEach, describe, expect, test } from "bun:test";
import { listWorkspaceTemplates, savedTemplateDefaults, workspaceLogoSize, workspaceTemplateDefaults } from "../packages/content-engine/src/workspaces";
import { useFakeDb } from "./helpers/fake-db";

/**
 * Template → Ukuran logo in the database: where new content's defaults are read the workspace's
 * size is on them, where the saved default is changed it is not, so following never turns into a
 * size of the template's own by itself.
 */
const template = (id: string, type = "carousel") => ({ id, slug: id.replace("tmpl_", "").replaceAll("_", "-"), name: id, type, isActive: true, version: 3, defaultConfig: {} });
const templates = [template("tmpl_cahaya_berita"), template("tmpl_stiker_berita"), template("tmpl_reels_card", "video"), template("tmpl_bincang_kabar"), template("tmpl_arcade_berita")];
let setting: unknown = { size: 0.85 };
let own: any[] = [];
const fake = useFakeDb((table) => {
  if (table === fake.schema.templates) return templates;
  if (table === fake.schema.workspaceTemplates) return own;
  if (table === fake.schema.appSettings) return setting === null ? [] : [{ key: "template_logo_size:ws_test", value: setting }];
  return [];
});
const saved = (templateId: string, defaultConfig: Record<string, any>, isEnabled = true) => ({ workspaceId: "ws_test", templateId, isEnabled, sort: 0, displayName: null, defaultConfig });
beforeEach(() => { setting = { size: 0.85 }; own = [saved("tmpl_cahaya_berita", {})]; fake.writes.length = 0; });

async function call(path: string, method: "PUT" | "PATCH", body: unknown, params: Record<string, string> = {}, { role = "admin", origin = "http://localhost" } = {}) {
  const route = await import(path) as Record<string, (event: any) => Promise<Response>>;
  const workspace = { id: "ws_test", name: "Uji", slug: "uji" };
  const user = { id: "usr", username: "u", name: "U", email: "u@example.invalid", role: "editor" };
  const url = new URL("http://localhost/api/x");
  const request = new Request(url, { method, headers: { origin, "content-type": "application/json" }, body: JSON.stringify(body) });
  try {
    const response = await route[method]({ request, url, params, locals: { user, workspace, membership: { workspaceId: workspace.id, role, viaAppAdmin: false }, workspaces: [{ ...workspace, role }] } });
    return { status: response.status, body: await response.json() };
  } catch (error: any) {
    if (typeof error?.status === "number") return { status: error.status, body: error.body };
    throw error;
  }
}
const put = (body: unknown, options = {}) => call("../apps/web/src/routes/api/templates/logo-size/+server", "PUT", body, {}, options);
const written = (table: unknown) => fake.writes.filter((write) => write.table === table).map((write) => write.data as any);

describe("reading a template's default", () => {
  test("new content starts at the workspace's size, with the design's own look whole", async () => {
    const config = await workspaceTemplateDefaults("ws_test", "tmpl_cahaya_berita");
    expect(config.editorialStyle.logoScale).toBe(0.85);
    expect(config.editorialStyle.chLayout).toBe("berita");
    expect(await savedTemplateDefaults("ws_test", "tmpl_cahaya_berita")).toEqual({});
  });
  test("a size of its own wins; no setting, or a broken one, changes nothing", async () => {
    own = [saved("tmpl_stiker_berita", { editorialStyle: { mkLayout: "berita", logoScale: 0.7 } })];
    expect((await workspaceTemplateDefaults("ws_test", "tmpl_stiker_berita")).editorialStyle.logoScale).toBe(0.7);
    own = [saved("tmpl_cahaya_berita", {})];
    for (const value of [null, { size: 1 }, { size: 40 }, "rusak"]) {
      setting = value;
      expect(await workspaceLogoSize("ws_test")).toBe(1);
      expect(await workspaceTemplateDefaults("ws_test", "tmpl_cahaya_berita")).toEqual({});
    }
    expect(await workspaceTemplateDefaults(null, "tmpl_cahaya_berita")).toEqual({});
  });
  test("the list pages and editors read shows it; as saved, it does not", async () => {
    const [shown] = await listWorkspaceTemplates("ws_test");
    expect([shown.id, shown.defaultConfig.editorialStyle.logoScale, shown.hasSavedDefault]).toEqual(["tmpl_cahaya_berita", 0.85, false]);
    expect((await listWorkspaceTemplates("ws_test", undefined, { asSaved: true }))[0].defaultConfig).toEqual({});
    own = [saved("tmpl_cahaya_berita", { width: 1080 })];
    expect((await listWorkspaceTemplates("ws_test"))[0].hasSavedDefault).toBe(true);
  });
  test("taking a template from the bank does not store the workspace's size in it", async () => {
    const { setWorkspaceTemplateEnabled } = await import("../apps/web/src/lib/server/workspace-templates");
    await setWorkspaceTemplateEnabled("ws_test", "tmpl_cahaya_berita", true);
    expect(written(fake.schema.workspaceTemplates)[0].defaultConfig).toEqual({});
  });
});

describe("PUT /api/templates/logo-size", () => {
  test("one size for all, a size for one, and one that follows again", async () => {
    own = [saved("tmpl_reels_card", { logoWidth: 220, logoScale: 1, headlineSize: 60 })];
    expect(await put({ size: 0.9, own: { tmpl_reels_card: null } })).toEqual({ status: 200, body: { size: 0.9, own: { tmpl_reels_card: null } } });
    expect(written(fake.schema.appSettings)).toEqual([expect.objectContaining({ value: { size: 0.9 } })]);
    expect(written(fake.schema.workspaceTemplates)).toEqual([expect.objectContaining({ defaultConfig: { headlineSize: 60 } })]);
    fake.writes.length = 0;
    expect((await put({ own: { tmpl_reels_card: 0.7 } })).status).toBe(200);
    expect(written(fake.schema.appSettings)).toEqual([]);
    expect(written(fake.schema.workspaceTemplates)).toEqual([expect.objectContaining({ defaultConfig: { logoWidth: 154, logoScale: 1, headlineSize: 60 } })]);
  });
  test("anything out of place is refused and nothing is written", async () => {
    for (const size of [0.4, 1.6, "0.9", null, Number.NaN]) expect(await put({ size })).toEqual({ status: 400, body: { error: "Ukuran logo harus 50% sampai 150%." } });
    expect((await put({ own: { tmpl_cahaya_berita: 3 } })).status).toBe(400);
    for (const bad of [null, [], "x", { own: [] }, { own: "x" }]) expect(await put(bad)).toEqual({ status: 400, body: { error: "Data ukuran logo tidak valid." } });
    // Not in this workspace, off in it, or a design without a logo size.
    own = [saved("tmpl_cahaya_berita", {}), saved("tmpl_arcade_berita", {}, false), saved("tmpl_bincang_kabar", {})];
    for (const id of ["tmpl_tidak_ada", "tmpl_arcade_berita", "tmpl_bincang_kabar", "__proto__x"]) expect((await put({ own: { [id]: 0.7 } })).status).toBe(400);
    expect((await put({ size: 0.9 }, { role: "creator" })).status).toBe(403);
    expect((await put({ size: 0.9 }, { origin: "https://lain.example" })).status).toBe(403);
    expect(fake.writes).toEqual([]);
  });
});

describe("Jadikan default from the editor", () => {
  const patch = (id: string, config: unknown) => call("../apps/web/src/routes/api/templates/[id]/default-config/+server", "PATCH", { config }, { id });
  test("content at the workspace's size leaves the template following it", async () => {
    const answer = await patch("tmpl_cahaya_berita", { editorialStyle: { chLayout: "berita", chTheme: "terang", logoScale: 0.85 } });
    expect(answer.status).toBe(200);
    expect(answer.body.template.defaultConfig.editorialStyle.logoScale).toBe(0.85);
    const [stored] = written(fake.schema.workspaceTemplates);
    expect(stored.defaultConfig.editorialStyle).toEqual({ chLayout: "berita", chTheme: "terang" });
  });
  test("another size is this template's own", async () => {
    await patch("tmpl_cahaya_berita", { editorialStyle: { chLayout: "berita", logoScale: 0.6 } });
    expect(written(fake.schema.workspaceTemplates)[0].defaultConfig.editorialStyle.logoScale).toBe(0.6);
  });
});
