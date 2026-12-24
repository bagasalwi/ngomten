import { describe, expect, test } from "bun:test";
import { readdirSync, readFileSync } from "node:fs";
import { join } from "node:path";
import { checkTemplateSeed, planTemplateSeed, type TemplateSeed } from "../packages/database/src/template-seed";
import { REELS_CAPTION_ZONE, REELS_CARD_ID } from "../packages/template-engine/src";
import { upgradeTemplateKey } from "../packages/template-engine/src/legacy-template-keys";

const seed = (): TemplateSeed => ({
  templates: [
    { id: "tmpl_a", name: "A", slug: "a", type: "carousel", version: 1, renderer: "html", defaultConfig: { width: 1080 }, schema: {}, isActive: true },
    { id: "tmpl_b", name: "B", slug: "b", type: "video", version: 1, renderer: "html", defaultConfig: { width: 1080 }, schema: {}, isActive: true },
  ],
  workspaces: [
    { id: "ws_one", name: "One", slug: "one", brand: { accent: "#AD171C" }, templates: [
      { templateId: "tmpl_a", displayName: "One A", defaultConfig: { width: 1080, headlineSize: 64 }, isEnabled: true, sort: 0 },
      { templateId: "tmpl_b", displayName: null, defaultConfig: {}, isEnabled: true, sort: 1 },
    ] },
  ],
});
const nothing = { templateIds: [], workspaceIds: [], workspaceTemplates: [] };

describe("planTemplateSeed", () => {
  test("an empty database gets the whole catalogue, the workspaces and their template lists", () => {
    const plan = planTemplateSeed(seed(), nothing);
    expect(plan.templates.insert.map((row) => row.id)).toEqual(["tmpl_a", "tmpl_b"]);
    expect(plan.workspaces.insert.map((row) => row.id)).toEqual(["ws_one"]);
    expect(plan.workspaces.insert[0].brand).toEqual({ accent: "#AD171C" });
    expect(plan.workspaceTemplates.insert).toEqual([
      { workspaceId: "ws_one", templateId: "tmpl_a", displayName: "One A", defaultConfig: { width: 1080, headlineSize: 64 }, isEnabled: true, sort: 0 },
      { workspaceId: "ws_one", templateId: "tmpl_b", displayName: null, defaultConfig: {}, isEnabled: true, sort: 1 },
    ]);
    expect(plan.templates.update).toEqual([]);
    expect(plan.workspaceTemplates.update).toEqual([]);
  });

  test("rows that are already there are left alone", () => {
    const plan = planTemplateSeed(seed(), { templateIds: ["tmpl_a"], workspaceIds: ["ws_one"], workspaceTemplates: [{ workspaceId: "ws_one", templateId: "tmpl_a" }] });
    expect(plan.templates.insert.map((row) => row.id)).toEqual(["tmpl_b"]);
    expect(plan.workspaces.insert).toEqual([]);
    expect(plan.workspaceTemplates.insert.map((row) => row.templateId)).toEqual(["tmpl_b"]);
    expect(plan.templates.update).toEqual([]);
    expect(plan.workspaceTemplates.update).toEqual([]);
    expect(plan.kept).toEqual({ templates: 1, workspaces: 1, workspaceTemplates: 1 });
  });

  test("with replace, rows that are already there take the file's values", () => {
    const plan = planTemplateSeed(seed(), { templateIds: ["tmpl_a"], workspaceIds: ["ws_one"], workspaceTemplates: [{ workspaceId: "ws_one", templateId: "tmpl_a" }] }, { replace: true });
    expect(plan.templates.update.map((row) => row.id)).toEqual(["tmpl_a"]);
    expect(plan.workspaceTemplates.update.map((row) => row.templateId)).toEqual(["tmpl_a"]);
    // A workspace's own name and brand are never overwritten.
    expect(plan.workspaces.insert).toEqual([]);
    expect(plan.kept).toEqual({ templates: 0, workspaces: 1, workspaceTemplates: 0 });
  });

  test("running it a second time changes nothing", () => {
    const first = planTemplateSeed(seed(), nothing);
    const second = planTemplateSeed(seed(), {
      templateIds: first.templates.insert.map((row) => row.id), workspaceIds: first.workspaces.insert.map((row) => row.id),
      workspaceTemplates: first.workspaceTemplates.insert.map(({ workspaceId, templateId }) => ({ workspaceId, templateId })),
    });
    expect([second.templates.insert, second.workspaces.insert, second.workspaceTemplates.insert].map((rows) => rows.length)).toEqual([0, 0, 0]);
  });
});

describe("checkTemplateSeed", () => {
  test("a sound file has no problems", () => { expect(checkTemplateSeed(seed())).toEqual([]); });

  test("the same id or slug twice is a problem", () => {
    const bad = seed();
    bad.templates.push({ ...bad.templates[0], slug: "other" }, { ...bad.templates[1], id: "tmpl_c" });
    expect(checkTemplateSeed(bad)).toEqual(["template id twice: tmpl_a", "template slug twice: b"]);
  });

  test("a workspace cannot list a template the catalogue does not have", () => {
    const bad = seed();
    bad.workspaces[0].templates.push({ templateId: "tmpl_gone", displayName: null, defaultConfig: {}, isEnabled: true, sort: 2 });
    expect(checkTemplateSeed(bad)).toEqual(["ws_one lists a template the catalogue does not have: tmpl_gone"]);
  });

  test("an uploaded file is a problem: it exists only on the machine it was uploaded to", () => {
    const bad = seed();
    bad.workspaces[0].brand = { primaryLogoUrl: "/api/storage/branding/ws_one/logo.png" };
    bad.templates[0].defaultConfig = { customLogoUrl: "/uploads/abc.png" };
    expect(checkTemplateSeed(bad)).toEqual([
      "tmpl_a points at an uploaded file: /uploads/abc.png",
      "ws_one brand points at an uploaded file: /api/storage/branding/ws_one/logo.png",
    ]);
  });

  test("a key that looks like a credential is a problem", () => {
    const bad = seed();
    bad.workspaces[0].templates[0].defaultConfig = { nested: { apiKey: "abc" } };
    expect(checkTemplateSeed(bad)).toEqual(["ws_one / tmpl_a holds a key that looks like a credential: apiKey"]);
  });
});

describe("packages/database/seeds/templates.json", () => {
  const file = JSON.parse(readFileSync(join(import.meta.dir, "../packages/database/seeds/templates.json"), "utf8")) as TemplateSeed;

  test("is sound", () => { expect(checkTemplateSeed(file)).toEqual([]); });

  test("holds every template a migration adds", () => {
    // A new template comes with a migration for production; a fresh local database gets it from this
    // file. Refresh the file with: bun --env-file=.env scripts/export-template-seed.ts
    const dir = join(import.meta.dir, "../packages/database/drizzle");
    const fromMigrations = new Set(readdirSync(dir).filter((name) => name.endsWith(".sql")).flatMap((name) => readFileSync(join(dir, name), "utf8").match(/tmpl_[a-z0-9_]+/g) ?? []));
    const ids = new Set(file.templates.map((template) => template.id));
    // Migrations before 0049 name templates by their old ids (legacy-template-keys.ts).
    expect([...fromMigrations].map((id) => upgradeTemplateKey(id)).filter((id) => !ids.has(id)).sort()).toEqual([]);
  });

  test("starts one neutral workspace: no brand, no display names, no media names", () => {
    expect(file.workspaces.map((workspace) => [workspace.id, workspace.brand])).toEqual([["ws_utama", null]]);
    expect(file.workspaces[0].templates.filter((row) => row.displayName !== null)).toEqual([]);
    expect(JSON.stringify(file).match(/mokultur|ngobrolin/gi)).toBeNull();
  });

  test("no saved Reels Card default puts the card under the apps' caption", () => {
    // A saved default wins over the code's, so the file has to agree with it.
    const saved = [...file.templates.map((row) => [row.id, row.defaultConfig]), ...file.workspaces.flatMap((workspace) => workspace.templates.map((row) => [row.templateId, row.defaultConfig]))]
      .filter(([id]) => id === REELS_CARD_ID).map(([, config]) => (config as Record<string, unknown>).cardBottom);
    expect(saved).toEqual([REELS_CAPTION_ZONE, REELS_CAPTION_ZONE]);
  });

  test("gives each workspace the two rows that render Template buatan through the catalogue", () => {
    const ids = file.templates.map((template) => template.id);
    expect(ids).toContain("tmpl_layers");
    expect(ids).toContain("tmpl_layers_reel");
    expect(file.workspaces.length).toBeGreaterThan(0);
  });
});
