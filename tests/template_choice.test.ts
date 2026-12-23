import { describe, expect, test } from "bun:test";
import { planTemplateChoice } from "../apps/web/src/lib/template-choice";
import { useFakeDb } from "./helpers/fake-db";

/**
 * Template → Pilih template: a workspace ticks which bank templates it uses and saves them at once
 * (PUT /api/templates/enabled). The list sent is the whole choice, in the workspace's order.
 */
const row = (id: string, isEnabled: boolean, bankActive = true) => ({ id, name: `Nama ${id}`, isEnabled, bankActive });
const bank = [row("a", true), row("b", true), row("c", true), row("d", false), row("e", false), row("mati", false, false), row("lama", true, false)];

describe("planTemplateChoice", () => {
  test("exactly the ticked templates stay, in the order sent; the rest go off", () => {
    expect(planTemplateChoice(bank, ["c", "a", "e"])).toEqual({ enable: ["c", "a", "e"], disable: ["b", "lama"] });
  });
  test("a template turned off in the bank cannot be added, but one the workspace already has may stay", () => {
    expect(planTemplateChoice(bank, ["a", "mati"])).toEqual({ status: 409, error: "“Nama mati” sedang dinonaktifkan di bank template." });
    expect(planTemplateChoice(bank, ["a", "lama"])).toEqual({ enable: ["a", "lama"], disable: ["b", "c"] });
  });
  test("an empty choice is allowed (a workspace may use only its own designs)", () => {
    expect(planTemplateChoice(bank, [])).toEqual({ enable: [], disable: ["a", "b", "c", "lama"] });
  });
  test("anything else is refused whole", () => {
    for (const bad of [null, "a", { a: true }, ["a", 1], ["a", "a"], ["a", "tidak_ada"], ["a", "tmpl_layers"]]) {
      expect(planTemplateChoice(bank, bad)).toEqual({ status: 400, error: "Pilihan template tidak valid." });
    }
  });
});

describe("PUT /api/templates/enabled", () => {
  const templates = [
    { id: "tmpl_a", name: "A", type: "video", isActive: true, defaultConfig: {} }, { id: "tmpl_b", name: "B", type: "video", isActive: true, defaultConfig: {} },
    { id: "tmpl_c", name: "C", type: "carousel", isActive: true, defaultConfig: {} },
  ];
  const own = [
    { workspaceId: "ws_test", templateId: "tmpl_a", isEnabled: true, sort: 0, displayName: "Punyaku", defaultConfig: { warna: 1 } },
    { workspaceId: "ws_test", templateId: "tmpl_b", isEnabled: true, sort: 1, displayName: null, defaultConfig: {} },
  ];
  const fake = useFakeDb((table) => (table === fake.schema.templates ? templates : table === fake.schema.workspaceTemplates ? own : []));
  const workspace = { id: "ws_test", name: "Test", slug: "test" };
  async function put(body: unknown, { role = "admin", origin = "http://localhost" } = {}) {
    fake.writes.length = 0;
    const { PUT } = await import("../apps/web/src/routes/api/templates/enabled/+server");
    const user = { id: "usr", username: "u", name: "U", email: "u@example.invalid", role: "editor" };
    const url = new URL("http://localhost/api/templates/enabled");
    const request = new Request(url, { method: "PUT", headers: { origin, "content-type": "application/json" }, body: JSON.stringify(body) });
    const locals = { user, workspace, membership: { workspaceId: workspace.id, role, viaAppAdmin: false }, workspaces: [{ ...workspace, role }] };
    try {
      const response = await PUT({ locals, request, url, params: {} } as any);
      return { status: response.status, body: await response.json() };
    } catch (error: any) {
      if (typeof error?.status === "number") return { status: error.status, body: error.body };
      throw error;
    }
  }

  test("saves the choice; a saved default and name are never written over", async () => {
    expect(await put({ templateIds: ["tmpl_c", "tmpl_a"] })).toEqual({ status: 200, body: { templateIds: ["tmpl_c", "tmpl_a"], added: 1, removed: 1 } });
    const updates = fake.writes.filter((write) => write.kind === "update").map((write) => write.data as Record<string, unknown>);
    expect(updates.some((data) => data.isEnabled === false)).toBe(true);
    expect(updates.every((data) => !("defaultConfig" in data) && !("displayName" in data))).toBe(true);
    const inserted = fake.writes.filter((write) => write.kind === "insert").flatMap((write) => write.data as any);
    expect(inserted).toHaveLength(1);
    expect(inserted[0]).toMatchObject({ workspaceId: "ws_test", templateId: "tmpl_c", isEnabled: true, sort: 0 });
  });
  test("creators, other sites and a wrong list change nothing", async () => {
    expect((await put({ templateIds: ["tmpl_a"] }, { role: "creator" })).status).toBe(403);
    expect((await put({ templateIds: ["tmpl_a"] }, { origin: "https://lain.example" })).status).toBe(403);
    expect((await put({ templateIds: ["tmpl_a", "tmpl_x"] })).status).toBe(400);
    expect((await put({})).status).toBe(400);
    expect(fake.writes).toEqual([]);
  });
});
