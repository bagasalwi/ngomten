import { afterAll, beforeAll, describe, expect, test } from "bun:test";
import fs from "node:fs/promises";
import os from "node:os";
import path from "node:path";
import { useFakeDb } from "./helpers/fake-db";

/**
 * Permission matrix for the protected API routes and pages.
 *   App Admin (users.role "admin"): AI/system settings, delete-all, the template bank, plus everything a workspace admin can do.
 *   Workspace admin: brand, brand kits, caption profiles, source monitors, social accounts, the workspace's templates.
 *   Creator: none of the above (403), nothing written.
 * No real database: the session lookup (users) and stored settings get fixture rows and every
 * other table is empty, so an allowed request runs past the guard and stops at its own
 * validation or "not found" instead of touching data.
 */
let currentUsers: Record<string, any>[] = [];
const SECRET = "sk-secret-value-123456";
const settingsRow = { key: "settings", value: { provider: "sumopod", apiBaseUrl: "https://ai.sumopod.com/v1", apiKey: SECRET, model: "m", temperature: 0.7, maxTokens: 4096 } };
const fake = useFakeDb((table) => (table === fake.schema.users ? currentUsers : table === fake.schema.appSettings ? [settingsRow] : []));
const writeKinds = () => fake.writes.map((write) => write.kind);

const workspace = { id: "ws_test", name: "Test", slug: "test" };
type Persona = { user: Record<string, any>; role: "admin" | "creator" };
const appAdmin: Persona = { user: { id: "usr_admin", username: "admin", name: "Admin", email: "admin@example.invalid", role: "admin", sessionVersion: 1 }, role: "admin" };
const workspaceAdmin: Persona = { user: { id: "usr_wsadmin", username: "wsadmin", name: "WS Admin", email: "wsadmin@example.invalid", role: "editor", sessionVersion: 1 }, role: "admin" };
const creator: Persona = { user: { id: "usr_creator", username: "creator", name: "Creator", email: "creator@example.invalid", role: "editor", sessionVersion: 1 }, role: "creator" };
const origin = "http://localhost";

let storageDir = "";
const previousStorageDir = process.env.STORAGE_LOCAL_DIR;
beforeAll(async () => {
  // Delete-all removes <storage>/content/<id>; point it at a throwaway directory.
  storageDir = await fs.mkdtemp(path.join(os.tmpdir(), "ngomten-admin-routes-"));
  process.env.STORAGE_LOCAL_DIR = storageDir;
});
afterAll(async () => {
  if (previousStorageDir === undefined) delete process.env.STORAGE_LOCAL_DIR;
  else process.env.STORAGE_LOCAL_DIR = previousStorageDir;
  await fs.rm(storageDir, { recursive: true, force: true });
});

function event(persona: Persona | null, method: string, pathname: string, body?: unknown, params: Record<string, string> = {}) {
  currentUsers = persona ? [persona.user] : [];
  const url = new URL(pathname, origin);
  const request = new Request(url, {
    method,
    headers: { origin, "content-type": "application/json" },
    ...(body === undefined ? {} : { body: JSON.stringify(body) }),
  });
  const locals = persona
    ? { user: persona.user, workspace, membership: { workspaceId: workspace.id, role: persona.role, viaAppAdmin: persona.user.role === "admin" }, workspaces: [{ ...workspace, role: persona.role }] }
    : { user: null, workspace: null, membership: null, workspaces: [] };
  return { locals, params, request, url, getClientAddress: () => "127.0.0.1", cookies: { get: () => undefined, set() {}, delete() {} } } as any;
}

/** Status and JSON body of a handler call, including errors thrown with SvelteKit's error(). */
async function outcome(run: () => Promise<Response>): Promise<{ status: number; body: any }> {
  try {
    const response = await run();
    return { status: response.status, body: await response.clone().json().catch(() => null) };
  } catch (error: any) {
    if (typeof error?.status === "number") return { status: error.status, body: error.body ?? null };
    throw error;
  }
}

type Case = { name: string; load: () => Promise<any>; method: string; path: string; params?: Record<string, string>; body?: unknown; level: "appAdmin" | "workspaceAdmin" };
const cases: Case[] = [
  { level: "appAdmin", name: "DELETE /api/content (Hapus Semua Konten)", load: () => import("../apps/web/src/routes/api/content/+server"), method: "DELETE", path: "/api/content" },
  { level: "appAdmin", name: "GET /api/settings/ai", load: () => import("../apps/web/src/routes/api/settings/ai/+server"), method: "GET", path: "/api/settings/ai" },
  { level: "appAdmin", name: "POST /api/settings/ai", load: () => import("../apps/web/src/routes/api/settings/ai/+server"), method: "POST", path: "/api/settings/ai", body: { model: "m" } },
  { level: "appAdmin", name: "POST /api/settings/ai/test", load: () => import("../apps/web/src/routes/api/settings/ai/test/+server"), method: "POST", path: "/api/settings/ai/test", body: { apiBaseUrl: "not a url" } },
  { level: "appAdmin", name: "GET /api/settings/transcription", load: () => import("../apps/web/src/routes/api/settings/transcription/+server"), method: "GET", path: "/api/settings/transcription" },
  { level: "appAdmin", name: "POST /api/settings/transcription", load: () => import("../apps/web/src/routes/api/settings/transcription/+server"), method: "POST", path: "/api/settings/transcription", body: { language: "id" } },
  { level: "appAdmin", name: "POST /api/settings/transcription/test", load: () => import("../apps/web/src/routes/api/settings/transcription/test/+server"), method: "POST", path: "/api/settings/transcription/test", body: { localModel: "../bin/evil" } },
  { level: "appAdmin", name: "GET /api/users", load: () => import("../apps/web/src/routes/api/users/+server"), method: "GET", path: "/api/users" },
  { level: "appAdmin", name: "GET /api/workspaces", load: () => import("../apps/web/src/routes/api/workspaces/+server"), method: "GET", path: "/api/workspaces" },
  { level: "appAdmin", name: "POST /api/workspaces", load: () => import("../apps/web/src/routes/api/workspaces/+server"), method: "POST", path: "/api/workspaces", body: { name: "" } },
  { level: "appAdmin", name: "PATCH /api/workspaces/[id]", load: () => import("../apps/web/src/routes/api/workspaces/[id]/+server"), method: "PATCH", path: "/api/workspaces/ws_x", params: { id: "ws_x" }, body: { name: "X" } },
  { level: "appAdmin", name: "POST /api/workspaces/[id]/members", load: () => import("../apps/web/src/routes/api/workspaces/[id]/members/+server"), method: "POST", path: "/api/workspaces/ws_x/members", params: { id: "ws_x" }, body: { userId: "u", role: "creator" } },
  { level: "appAdmin", name: "PATCH /api/workspaces/[id]/members/[userId]", load: () => import("../apps/web/src/routes/api/workspaces/[id]/members/[userId]/+server"), method: "PATCH", path: "/api/workspaces/ws_x/members/u", params: { id: "ws_x", userId: "u" }, body: { role: "admin" } },
  { level: "appAdmin", name: "DELETE /api/workspaces/[id]/members/[userId]", load: () => import("../apps/web/src/routes/api/workspaces/[id]/members/[userId]/+server"), method: "DELETE", path: "/api/workspaces/ws_x/members/u", params: { id: "ws_x", userId: "u" } },
  { level: "appAdmin", name: "GET /api/template-bank", load: () => import("../apps/web/src/routes/api/template-bank/+server"), method: "GET", path: "/api/template-bank" },
  { level: "appAdmin", name: "PATCH /api/template-bank/[id]", load: () => import("../apps/web/src/routes/api/template-bank/[id]/+server"), method: "PATCH", path: "/api/template-bank/tmpl_x", params: { id: "tmpl_x" }, body: { isActive: false } },
  { level: "workspaceAdmin", name: "PUT /api/brand", load: () => import("../apps/web/src/routes/api/brand/+server"), method: "PUT", path: "/api/brand", body: { brand: { accent: "red" } } },
  { level: "workspaceAdmin", name: "POST /api/caption-profiles", load: () => import("../apps/web/src/routes/api/caption-profiles/+server"), method: "POST", path: "/api/caption-profiles" },
  { level: "workspaceAdmin", name: "PATCH /api/templates/[id]", load: () => import("../apps/web/src/routes/api/templates/[id]/+server"), method: "PATCH", path: "/api/templates/tmpl_x", params: { id: "tmpl_x" }, body: { displayName: "X" } },
  { level: "workspaceAdmin", name: "PUT /api/templates/enabled", load: () => import("../apps/web/src/routes/api/templates/enabled/+server"), method: "PUT", path: "/api/templates/enabled", body: { templateIds: ["tmpl_x"] } },
  { level: "workspaceAdmin", name: "PATCH /api/workspace-prefs (Setelah tayang)", load: () => import("../apps/web/src/routes/api/workspace-prefs/+server"), method: "PATCH", path: "/api/workspace-prefs", body: { afterPublish: "x" } },
  { level: "workspaceAdmin", name: "PUT /api/templates/logo-size", load: () => import("../apps/web/src/routes/api/templates/logo-size/+server"), method: "PUT", path: "/api/templates/logo-size", body: { size: 9 } },
  { level: "workspaceAdmin", name: "PUT /api/templates/order", load: () => import("../apps/web/src/routes/api/templates/order/+server"), method: "PUT", path: "/api/templates/order", body: { templateIds: [] } },
  { level: "workspaceAdmin", name: "PATCH /api/templates/[id]/default-config", load: () => import("../apps/web/src/routes/api/templates/[id]/default-config/+server"), method: "PATCH", path: "/api/templates/tmpl_x/default-config", params: { id: "tmpl_x" }, body: { config: { headlineSize: 60 } } },
  { level: "workspaceAdmin", name: "PATCH /api/templates/[id]/enabled", load: () => import("../apps/web/src/routes/api/templates/[id]/enabled/+server"), method: "PATCH", path: "/api/templates/tmpl_x/enabled", params: { id: "tmpl_x" }, body: { isEnabled: false } },
  { level: "workspaceAdmin", name: "PATCH /api/caption-profiles/[id]", load: () => import("../apps/web/src/routes/api/caption-profiles/[id]/+server"), method: "PATCH", path: "/api/caption-profiles/cap_x", params: { id: "cap_x" }, body: { name: "X" } },
  { level: "workspaceAdmin", name: "GET /api/source-monitors", load: () => import("../apps/web/src/routes/api/source-monitors/+server"), method: "GET", path: "/api/source-monitors" },
  { level: "workspaceAdmin", name: "POST /api/source-monitors", load: () => import("../apps/web/src/routes/api/source-monitors/+server"), method: "POST", path: "/api/source-monitors", body: { kind: "nope" } },
  { level: "workspaceAdmin", name: "PATCH /api/source-monitors/[id]", load: () => import("../apps/web/src/routes/api/source-monitors/[id]/+server"), method: "PATCH", path: "/api/source-monitors/srcmon_x", params: { id: "srcmon_x" }, body: { label: "X" } },
  { level: "workspaceAdmin", name: "DELETE /api/source-monitors/[id]", load: () => import("../apps/web/src/routes/api/source-monitors/[id]/+server"), method: "DELETE", path: "/api/source-monitors/srcmon_x", params: { id: "srcmon_x" } },
  { level: "workspaceAdmin", name: "POST /api/source-monitors/[id]/check", load: () => import("../apps/web/src/routes/api/source-monitors/[id]/check/+server"), method: "POST", path: "/api/source-monitors/srcmon_x/check", params: { id: "srcmon_x" } },
  { level: "workspaceAdmin", name: "POST /api/social/instagram/login", load: () => import("../apps/web/src/routes/api/social/instagram/login/+server"), method: "POST", path: "/api/social/instagram/login", body: { username: "", password: "" } },
  { level: "workspaceAdmin", name: "GET /api/social/instagram/login/[loginId]", load: () => import("../apps/web/src/routes/api/social/instagram/login/[loginId]/+server"), method: "GET", path: "/api/social/instagram/login/lg_x", params: { loginId: "lg_x" } },
  { level: "workspaceAdmin", name: "POST /api/social/instagram/login/[loginId]/code", load: () => import("../apps/web/src/routes/api/social/instagram/login/[loginId]/code/+server"), method: "POST", path: "/api/social/instagram/login/lg_x/code", params: { loginId: "lg_x" }, body: { code: "123456" } },
  { level: "workspaceAdmin", name: "DELETE /api/social/instagram/login/[loginId]", load: () => import("../apps/web/src/routes/api/social/instagram/login/[loginId]/+server"), method: "DELETE", path: "/api/social/instagram/login/lg_x", params: { loginId: "lg_x" } },
  { level: "workspaceAdmin", name: "POST /api/social/instagram/window", load: () => import("../apps/web/src/routes/api/social/instagram/window/+server"), method: "POST", path: "/api/social/instagram/window", body: {} },
  { level: "workspaceAdmin", name: "POST /api/social/instagram/import", load: () => import("../apps/web/src/routes/api/social/instagram/import/+server"), method: "POST", path: "/api/social/instagram/import", body: { sessionId: "" } },
  { level: "workspaceAdmin", name: "POST /api/social/tiktok/login", load: () => import("../apps/web/src/routes/api/social/tiktok/login/+server"), method: "POST", path: "/api/social/tiktok/login", body: { username: "" } },
  { level: "workspaceAdmin", name: "GET /api/social/tiktok/login/[loginId]", load: () => import("../apps/web/src/routes/api/social/tiktok/login/[loginId]/+server"), method: "GET", path: "/api/social/tiktok/login/lg_x", params: { loginId: "lg_x" } },
  { level: "workspaceAdmin", name: "DELETE /api/social/tiktok/login/[loginId]", load: () => import("../apps/web/src/routes/api/social/tiktok/login/[loginId]/+server"), method: "DELETE", path: "/api/social/tiktok/login/lg_x", params: { loginId: "lg_x" } },
  { level: "workspaceAdmin", name: "POST /api/social/tiktok/import", load: () => import("../apps/web/src/routes/api/social/tiktok/import/+server"), method: "POST", path: "/api/social/tiktok/import", body: { username: "" } },
  { level: "workspaceAdmin", name: "POST /api/social/accounts/[id]/retry-held", load: () => import("../apps/web/src/routes/api/social/accounts/[id]/retry-held/+server"), method: "POST", path: "/api/social/accounts/sa_x/retry-held", params: { id: "sa_x" } },
  { level: "workspaceAdmin", name: "DELETE /api/social/accounts/[id]", load: () => import("../apps/web/src/routes/api/social/accounts/[id]/+server"), method: "DELETE", path: "/api/social/accounts/sa_x", params: { id: "sa_x" } },
  { level: "workspaceAdmin", name: "PUT /api/link-bio", load: () => import("../apps/web/src/routes/api/link-bio/+server"), method: "PUT", path: "/api/link-bio", body: { linkBio: { links: [] } } },
  { level: "workspaceAdmin", name: "POST /api/brand-kits", load: () => import("../apps/web/src/routes/api/brand-kits/+server"), method: "POST", path: "/api/brand-kits", body: { name: "" } },
  { level: "workspaceAdmin", name: "PATCH /api/brand-kits/[id]", load: () => import("../apps/web/src/routes/api/brand-kits/[id]/+server"), method: "PATCH", path: "/api/brand-kits/bk_x", params: { id: "bk_x" }, body: { name: "X" } },
  { level: "workspaceAdmin", name: "DELETE /api/brand-kits/[id]", load: () => import("../apps/web/src/routes/api/brand-kits/[id]/+server"), method: "DELETE", path: "/api/brand-kits/bk_x", params: { id: "bk_x" } },
];

describe("protected API routes", () => {
  for (const item of cases) {
    const who = item.level === "appAdmin" ? "App Admin only" : "workspace admin and App Admin";
    test(`${item.name}: ${who}`, async () => {
      const handler = (await item.load())[item.method];
      const call = (persona: Persona | null) => outcome(() => handler(event(persona, item.method, item.path, item.body, item.params)));
      fake.writes.length = 0;
      expect((await call(null)).status).toBe(401);
      const refused = await call(creator);
      expect(refused.status).toBe(403);
      expect(refused.body).toMatchObject({ error: expect.any(String) });
      // Nothing was written on behalf of a refused session.
      expect(writeKinds()).toEqual([]);
      const asWorkspaceAdmin = await call(workspaceAdmin);
      if (item.level === "appAdmin") {
        expect(asWorkspaceAdmin.status).toBe(403);
        expect(writeKinds()).toEqual([]);
      } else {
        expect([401, 403]).not.toContain(asWorkspaceAdmin.status);
      }
      expect([401, 403]).not.toContain((await call(appAdmin)).status);
    });
  }

  test("social posts: any member may post and read, never without a session; accounts stay admin-only", async () => {
    const posts = await import("../apps/web/src/routes/api/social/posts/+server");
    const accounts = await import("../apps/web/src/routes/api/social/accounts/+server");
    const previous = process.env.SOCIAL_SECRETS_KEY;
    process.env.SOCIAL_SECRETS_KEY = Buffer.alloc(32, 3).toString("base64");
    try {
      expect((await outcome(() => posts.POST(event(null, "POST", "/api/social/posts", { targets: [] })))).status).toBe(401);
      fake.writes.length = 0;
      const asCreator = await outcome(() => posts.POST(event(creator, "POST", "/api/social/posts", { caption: "x", targets: [] })));
      expect(asCreator.status).toBe(400);
      expect(asCreator.body.error).toContain("akun tujuan");
      expect(writeKinds()).toEqual([]);
      expect((await outcome(() => posts.GET(event(creator, "GET", "/api/social/posts")))).status).toBe(200);
      const list = await outcome(() => accounts.GET(event(creator, "GET", "/api/social/accounts")));
      expect(list.status).toBe(200);
      expect(JSON.stringify(list.body)).not.toMatch(/secret|password|settings/i);
    } finally {
      if (previous === undefined) delete process.env.SOCIAL_SECRETS_KEY; else process.env.SOCIAL_SECRETS_KEY = previous;
    }
  });

  test("an admin's settings reads never contain the stored API keys", async () => {
    const ai = await (await import("../apps/web/src/routes/api/settings/ai/+server")).GET(event(appAdmin, "GET", "/api/settings/ai"));
    const aiText = await ai.text();
    expect(ai.status).toBe(200);
    expect(aiText).not.toContain(SECRET);
    expect(JSON.parse(aiText).config.hasApiKey).toBe(true);
    const transcription = await (await import("../apps/web/src/routes/api/settings/transcription/+server")).GET(event(appAdmin, "GET", "/api/settings/transcription"));
    expect(await transcription.text()).not.toContain(SECRET);
  });

  test("delete-all runs for the App Admin and only inside the active workspace", async () => {
    fake.writes.length = 0;
    const response = await (await import("../apps/web/src/routes/api/content/+server")).DELETE(event(appAdmin, "DELETE", "/api/content"));
    expect(response.status).toBe(200);
    // No contents in the fake workspace: the only delete is that workspace's jobs.
    expect(fake.writes.filter((write) => write.kind === "delete").map((write) => write.table)).toEqual([fake.schema.jobs]);
  });
});

describe("social accounts never expose credentials", () => {
  test("the public columns never include the encrypted secret or the old token", async () => {
    const { SOCIAL_ACCOUNT_PUBLIC_FIELDS } = await import("../apps/web/src/lib/server/social-accounts");
    const keys = Object.keys(SOCIAL_ACCOUNT_PUBLIC_FIELDS);
    expect(keys).not.toContain("secretData");
    expect(keys).not.toContain("credentialData");
    expect(keys).toContain("proxyHint");
  });
});

describe("protected pages send lower roles to the dashboard", () => {
  const pages = [
    ["/settings", "appAdmin", () => import("../apps/web/src/routes/settings/+page.server")],
    ["/users", "appAdmin", () => import("../apps/web/src/routes/users/+page.server")],
    ["/workspaces", "appAdmin", () => import("../apps/web/src/routes/workspaces/+page.server")],
    ["/template-bank", "appAdmin", () => import("../apps/web/src/routes/template-bank/+page.server")],
    ["/brand", "workspaceAdmin", () => import("../apps/web/src/routes/brand/+page.server")],
    ["/members", "workspaceAdmin", () => import("../apps/web/src/routes/members/+page.server")],
    ["/jobs", "appAdmin", () => import("../apps/web/src/routes/jobs/+page.server")],
    ["/sources", "workspaceAdmin", () => import("../apps/web/src/routes/sources/+page.server")],
    ["/caption-profiles", "workspaceAdmin", () => import("../apps/web/src/routes/caption-profiles/+page.server")],
    ["/templates", "workspaceAdmin", () => import("../apps/web/src/routes/templates/+page.server")],
    ["/templates/pilih", "workspaceAdmin", () => import("../apps/web/src/routes/templates/pilih/+page.server")],
    ["/templates/logo", "workspaceAdmin", () => import("../apps/web/src/routes/templates/logo/+page.server")],
    ["/templates/brand-kits", "workspaceAdmin", () => import("../apps/web/src/routes/templates/brand-kits/+page.server")],
    ["/publishing", "workspaceAdmin", () => import("../apps/web/src/routes/publishing/+page.server")],
  ] as const;
  for (const [name, level, load] of pages) {
    const refused = level === "appAdmin" ? [creator, workspaceAdmin] : [creator];
    test(`${name}: ${level === "appAdmin" ? "App Admin" : "workspace admin"} only`, async () => {
      const page = await load();
      for (const persona of refused) {
        let redirected: any = null;
        try { await page.load(event(persona, "GET", name)); } catch (error) { redirected = error; }
        expect(redirected?.status).toBe(303);
        expect(redirected?.location).toBe("/dashboard");
      }
    });
  }
});
