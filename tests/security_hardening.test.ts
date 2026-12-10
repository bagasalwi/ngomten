import { describe, expect, test } from "bun:test";
import { useFakeDb } from "./helpers/fake-db";
import { storageResponse } from "../apps/web/src/lib/server/storage-response";

// The login test signs a session: SESSION_SECRET only (no built-in fallback).
process.env.SESSION_SECRET ||= "test-session-secret-hardening";

let rows: Record<string, any[]> = {};
const fake = useFakeDb((table) => {
  if (table === fake.schema.contentOutputs) return rows.outputs || [];
  if (table === fake.schema.carouselSlides) return rows.slides || [];
  if (table === fake.schema.users) return rows.users || [];
  return [];
});

// Signed in, active workspace, creator role: editing outputs and slides is creator work.
const locals = { user: { id: "usr_1", role: "editor" }, workspace: { id: "ws_1", name: "W", slug: "w" }, membership: { workspaceId: "ws_1", role: "creator", viaAppAdmin: false }, workspaces: [] };
/** Scoped lookups select { output } / { slide } through a join; the fake returns the row under both shapes. */
const scoped = <T extends Record<string, unknown>>(key: string, row: T) => ({ ...row, [key]: row });
const patch = (url: string, body: unknown) => new Request(`http://localhost${url}`, { method: "PATCH", headers: { "content-type": "application/json" }, body: JSON.stringify(body) });

describe("editor PATCH routes only change editable fields", () => {
  test("an output cannot be moved to another content or given a render", async () => {
    rows = { outputs: [scoped("output", { id: "out_1", contentId: "cnt_1", templateId: null, status: "draft", type: "carousel", config: {} })] };
    fake.writes.length = 0;
    const { PATCH } = await import("../apps/web/src/routes/api/outputs/[id]/+server");
    const response = await PATCH({ locals, params: { id: "out_1" }, request: patch("/api/outputs/out_1", { name: "Baru", contentId: "cnt_other", activeRenderId: "rnd_x", id: "out_2", config: { headline: "A" } }) } as any);
    expect(response.status).toBe(200);
    const update = fake.writes.find((write) => write.kind === "update" && write.table === fake.schema.contentOutputs)!.data as Record<string, unknown>;
    expect(update.name).toBe("Baru");
    expect(update).not.toHaveProperty("contentId");
    expect(update).not.toHaveProperty("activeRenderId");
    expect(update).not.toHaveProperty("id");
  });

  test("a slide cannot be moved to another output", async () => {
    rows = { slides: [scoped("slide", { id: "sld_1", outputId: "out_1" })] };
    fake.writes.length = 0;
    const { PATCH } = await import("../apps/web/src/routes/api/slides/[id]/+server");
    const response = await PATCH({ locals, params: { id: "sld_1" }, request: patch("/api/slides/sld_1", { outputId: "out_other", position: 9, content: { title: "x" } }) } as any);
    expect(response.status).toBe(200);
    const update = fake.writes.find((write) => write.kind === "update" && write.table === fake.schema.carouselSlides)!.data as Record<string, unknown>;
    expect(update.content).toEqual({ title: "x" });
    expect(update).not.toHaveProperty("outputId");
    expect(update).not.toHaveProperty("position");
  });
});

describe("served SVG uploads cannot run scripts", () => {
  test("svg responses carry a sandbox CSP; every response is nosniff", async () => {
    const storage = { getSize: async () => 3, getStream: async () => new Response("abc") } as any;
    const svg = await storageResponse(storage, "branding/logo.svg", "image/svg+xml", null);
    expect(svg.headers.get("Content-Security-Policy")).toContain("sandbox");
    expect(svg.headers.get("X-Content-Type-Options")).toBe("nosniff");
    const png = await storageResponse(storage, "branding/logo.png", "image/png", null);
    expect(png.headers.get("Content-Security-Policy")).toBeNull();
  });
});

describe("login redirect stays on this site", () => {
  for (const [target, expected] of [["/content?x=1", "/content?x=1"], ["//evil.example/path", "/"], ["/\\evil.example", "/"], ["https://evil.example", "/"]] as const) {
    test(`redirect=${target} -> ${expected}`, async () => {
      rows = { users: [{ id: "usr_1", username: "editor", email: "e@x", name: "E", role: "editor", sessionVersion: 1, passwordHash: await Bun.password.hash("a secure password", { algorithm: "argon2id" }) }] };
      const { actions } = await import("../apps/web/src/routes/login/+page.server");
      const form = new FormData();
      form.set("username", "editor");
      form.set("password", "a secure password");
      const url = new URL(`http://localhost/login?redirect=${encodeURIComponent(target)}`);
      let thrown: any = null;
      try { await actions.default({ request: new Request(url, { method: "POST", body: form }), cookies: { set() {}, get() { return undefined; }, delete() {} }, url } as any); } catch (error) { thrown = error; }
      expect(thrown?.status).toBe(303);
      expect(thrown?.location).toBe(expected);
    });
  }
});
