import { beforeAll, describe, expect, test } from "bun:test";
import { MOKULTUR_BRAND_KIT } from "../packages/template-engine/src";
import { useFakeDb } from "./helpers/fake-db";

// No real database: the auth lookup reads this user list through a fake query chain.
let users: Record<string, any>[] = [];
const queries: string[] = [];
useFakeDb(() => { queries.push("select"); return users; });
void queries;

let lib: typeof import("../apps/web/src/lib/server/brand-kits");
beforeAll(async () => { lib = await import("../apps/web/src/lib/server/brand-kits"); });

function memoryStore() {
  const rows = new Map<string, any>();
  const store = {
    rows,
    async list() { return [...rows.values()].sort((a, b) => Number(b.isDefault) - Number(a.isDefault) || a.name.localeCompare(b.name)); },
    async get(id: string) { return rows.get(id) || null; },
    async insert(row: any) { rows.set(row.id, { ...row }); },
    async update(id: string, patch: any) { rows.set(id, { ...rows.get(id), ...patch }); },
    async clearDefault(keepId: string) { for (const [id, row] of rows) if (id !== keepId) rows.set(id, { ...row, isDefault: false }); },
    async remove(id: string) { rows.delete(id); },
  };
  return store;
}

const admin = { id: "usr_admin", username: "admin", name: "Admin", email: "a@x", role: "admin", sessionVersion: 1 };
const editor = { ...admin, id: "usr_editor", role: "editor" };
const url = new URL("http://localhost/api/brand-kits");
const request = (origin = url.origin) => new Request(url, { method: "POST", headers: { origin } });

describe("brand kit API service (mocked storage)", () => {
  test("write guard: workspace admins only, same origin only", async () => {
    const workspace = { id: "ws_a", name: "A", slug: "a" };
    const as = (user: any, role: "admin" | "creator") => ({ user, workspace, membership: { workspaceId: workspace.id, role, viaAppAdmin: false } });
    const ok = await lib.guardBrandKitWrite(as(editor, "admin"), request(), url);
    expect("user" in ok && ok.user.id).toBe("usr_editor");
    expect("workspaceId" in ok && ok.workspaceId).toBe("ws_a");
    const appAdmin = await lib.guardBrandKitWrite(as(admin, "admin"), request(), url);
    expect("user" in appAdmin && appAdmin.user.id).toBe("usr_admin");
    const crossSite = await lib.guardBrandKitWrite(as(admin, "admin"), request("https://evil.example"), url);
    expect("response" in crossSite && crossSite.response.status).toBe(403);
    const forbidden = await lib.guardBrandKitWrite(as(editor, "creator"), request(), url);
    expect("response" in forbidden && forbidden.response.status).toBe(403);
    const noWorkspace = await lib.guardBrandKitWrite({ user: admin, workspace: null, membership: null }, request(), url);
    expect("response" in noWorkspace && noWorkspace.response.status).toBe(403);
    const anonymous = await lib.guardBrandKitWrite({}, request(), url);
    expect("response" in anonymous && anonymous.response.status).toBe(401);
  });

  test("create validates, normalizes and keeps a single default", async () => {
    const store = memoryStore();
    const service = lib.brandKitService(store, () => new Date("2026-10-12T00:00:00Z"));
    expect((await service.create({ name: "", config: MOKULTUR_BRAND_KIT }, admin.id)).status).toBe(400);
    expect((await service.create({ name: "Rusak", config: { ...MOKULTUR_BRAND_KIT, ink: "black" } }, admin.id)).error).toContain("Warna judul");
    expect((await service.create({ name: "Rusak", config: MOKULTUR_BRAND_KIT, isDefault: "ya" }, admin.id)).status).toBe(400);
    const first = await service.create({ name: " Mokultur ", config: { ...MOKULTUR_BRAND_KIT, accent: "#ad171c" }, isDefault: true }, admin.id);
    expect(first.status).toBe(201);
    expect(first.kit).toMatchObject({ name: "Mokultur", isDefault: true, createdBy: "usr_admin" });
    expect(first.kit!.config.accent).toBe("#AD171C");
    const second = await service.create({ name: "Ngobrolin Kultur", config: { ...MOKULTUR_BRAND_KIT, logo: { variant: "ngobrolin" } }, isDefault: true }, admin.id);
    const list = await service.list();
    expect(list.map((kit) => [kit.name, kit.isDefault])).toEqual([["Ngobrolin Kultur", true], ["Mokultur", false]]);
    expect(second.kit!.id).not.toBe(first.kit!.id);
  });

  test("update: partial fields, set default, 404 and empty patches", async () => {
    const store = memoryStore();
    const service = lib.brandKitService(store);
    const a = (await service.create({ name: "A", config: MOKULTUR_BRAND_KIT, isDefault: true }, null)).kit!;
    const b = (await service.create({ name: "B", config: MOKULTUR_BRAND_KIT }, null)).kit!;
    expect((await service.update("missing", { name: "X" })).status).toBe(404);
    expect((await service.update(b.id, {})).status).toBe(400);
    expect((await service.update(b.id, { config: { ...MOKULTUR_BRAND_KIT, footer: { type: "custom" } } })).status).toBe(400);
    const renamed = await service.update(b.id, { name: "B2", isDefault: true });
    expect(renamed.kit).toMatchObject({ name: "B2", isDefault: true });
    expect(store.rows.get(a.id).isDefault).toBe(false);
    const recoloured = await service.update(a.id, { config: { ...MOKULTUR_BRAND_KIT, background: "#111111" } });
    expect(recoloured.kit!.config.background).toBe("#111111");
    expect(recoloured.kit!.name).toBe("A");
  });

  test("delete removes the kit and reports missing ones", async () => {
    const store = memoryStore();
    const service = lib.brandKitService(store);
    const kit = (await service.create({ name: "Hapus", config: MOKULTUR_BRAND_KIT }, null)).kit!;
    expect((await service.remove(kit.id)).status).toBe(200);
    expect(store.rows.size).toBe(0);
    expect((await service.remove(kit.id)).status).toBe(404);
  });

  test("body parser rejects non-objects", () => {
    expect("error" in lib.parseBrandKitBody(null, false)).toBe(true);
    expect("error" in lib.parseBrandKitBody([], true)).toBe(true);
    const parsed = lib.parseBrandKitBody({ isDefault: false }, true);
    expect("values" in parsed && parsed.values).toEqual({ isDefault: false });
  });
});
