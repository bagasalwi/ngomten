import { afterAll, beforeAll, describe, expect, test } from "bun:test";
import fs from "node:fs/promises";
import os from "node:os";
import path from "node:path";
import { useFakeDb } from "./helpers/fake-db";

/**
 * Phase-1 security hotfix: settings, delete-all and integrations are App Admin only.
 * No real database: the session lookup (users) and stored settings get fixture rows and every
 * other table is empty, so an admin request runs past the guard and stops at its own
 * validation or "not found" instead of touching data.
 */
let currentUsers: Record<string, any>[] = [];
const SECRET = "sk-secret-value-123456";
const settingsRow = { key: "settings", value: { provider: "sumopod", apiBaseUrl: "https://ai.sumopod.com/v1", apiKey: SECRET, model: "m", temperature: 0.7, maxTokens: 4096 } };
const fake = useFakeDb((table) => (table === fake.schema.users ? currentUsers : table === fake.schema.appSettings ? [settingsRow] : []));
const writes = {
  get length() { return fake.writes.length; },
  set length(value: number) { fake.writes.length = value; },
  kinds: () => fake.writes.map((write) => write.kind),
};

const admin = { id: "usr_admin", username: "admin", name: "Admin", email: "admin@example.invalid", role: "admin", sessionVersion: 1 };
const editor = { ...admin, id: "usr_editor", username: "editor", email: "editor@example.invalid", role: "editor" };
const origin = "http://localhost";

let storageDir = "";
const previousStorageDir = process.env.STORAGE_LOCAL_DIR;
beforeAll(async () => {
  // Delete-all removes <storage>/content; point it at a throwaway directory.
  storageDir = await fs.mkdtemp(path.join(os.tmpdir(), "mokusocial-admin-routes-"));
  process.env.STORAGE_LOCAL_DIR = storageDir;
});
afterAll(async () => {
  if (previousStorageDir === undefined) delete process.env.STORAGE_LOCAL_DIR;
  else process.env.STORAGE_LOCAL_DIR = previousStorageDir;
  await fs.rm(storageDir, { recursive: true, force: true });
});

function event(user: Record<string, any> | null, method: string, pathname: string, body?: unknown, params: Record<string, string> = {}) {
  currentUsers = user ? [user] : [];
  const url = new URL(pathname, origin);
  const request = new Request(url, {
    method,
    headers: { origin, "content-type": "application/json" },
    ...(body === undefined ? {} : { body: JSON.stringify(body) }),
  });
  return { locals: { user }, params, request, url, cookies: { get: () => undefined, set() {}, delete() {} } } as any;
}

/** Status of a handler call, including errors thrown with SvelteKit's error(). */
async function statusOf(run: () => Promise<Response>): Promise<number> {
  try {
    return (await run()).status;
  } catch (error: any) {
    if (typeof error?.status === "number") return error.status;
    throw error;
  }
}

type Case = { name: string; load: () => Promise<any>; method: string; path: string; params?: Record<string, string>; body?: unknown };
const cases: Case[] = [
  { name: "DELETE /api/content (Hapus Semua Konten)", load: () => import("../apps/web/src/routes/api/content/+server"), method: "DELETE", path: "/api/content" },
  { name: "GET /api/settings/ai", load: () => import("../apps/web/src/routes/api/settings/ai/+server"), method: "GET", path: "/api/settings/ai" },
  { name: "POST /api/settings/ai", load: () => import("../apps/web/src/routes/api/settings/ai/+server"), method: "POST", path: "/api/settings/ai", body: { model: "m" } },
  { name: "POST /api/settings/ai/test", load: () => import("../apps/web/src/routes/api/settings/ai/test/+server"), method: "POST", path: "/api/settings/ai/test", body: { apiBaseUrl: "not a url" } },
  { name: "GET /api/settings/transcription", load: () => import("../apps/web/src/routes/api/settings/transcription/+server"), method: "GET", path: "/api/settings/transcription" },
  { name: "POST /api/settings/transcription", load: () => import("../apps/web/src/routes/api/settings/transcription/+server"), method: "POST", path: "/api/settings/transcription", body: { language: "id" } },
  { name: "POST /api/settings/transcription/test", load: () => import("../apps/web/src/routes/api/settings/transcription/test/+server"), method: "POST", path: "/api/settings/transcription/test", body: { localModel: "../bin/evil" } },
  { name: "PATCH /api/caption-profiles/[id]", load: () => import("../apps/web/src/routes/api/caption-profiles/[id]/+server"), method: "PATCH", path: "/api/caption-profiles/cap_x", params: { id: "cap_x" }, body: { name: "X" } },
  { name: "POST /api/source-monitors", load: () => import("../apps/web/src/routes/api/source-monitors/+server"), method: "POST", path: "/api/source-monitors", body: { kind: "nope" } },
  { name: "PATCH /api/source-monitors/[id]", load: () => import("../apps/web/src/routes/api/source-monitors/[id]/+server"), method: "PATCH", path: "/api/source-monitors/srcmon_x", params: { id: "srcmon_x" }, body: { label: "X" } },
  { name: "DELETE /api/source-monitors/[id]", load: () => import("../apps/web/src/routes/api/source-monitors/[id]/+server"), method: "DELETE", path: "/api/source-monitors/srcmon_x", params: { id: "srcmon_x" } },
  { name: "POST /api/source-monitors/[id]/check", load: () => import("../apps/web/src/routes/api/source-monitors/[id]/check/+server"), method: "POST", path: "/api/source-monitors/srcmon_x/check", params: { id: "srcmon_x" } },
  { name: "GET /api/social-accounts/[id]", load: () => import("../apps/web/src/routes/api/social-accounts/[id]/+server"), method: "GET", path: "/api/social-accounts/sa_x", params: { id: "sa_x" } },
  { name: "PATCH /api/social-accounts/[id]", load: () => import("../apps/web/src/routes/api/social-accounts/[id]/+server"), method: "PATCH", path: "/api/social-accounts/sa_x", params: { id: "sa_x" }, body: { displayName: "X" } },
  { name: "POST /api/social-accounts/[id]/test", load: () => import("../apps/web/src/routes/api/social-accounts/[id]/test/+server"), method: "POST", path: "/api/social-accounts/sa_x/test", params: { id: "sa_x" } },
  { name: "POST /api/brand-kits", load: () => import("../apps/web/src/routes/api/brand-kits/+server"), method: "POST", path: "/api/brand-kits", body: { name: "" } },
  { name: "PATCH /api/brand-kits/[id]", load: () => import("../apps/web/src/routes/api/brand-kits/[id]/+server"), method: "PATCH", path: "/api/brand-kits/bk_x", params: { id: "bk_x" }, body: { name: "X" } },
  { name: "DELETE /api/brand-kits/[id]", load: () => import("../apps/web/src/routes/api/brand-kits/[id]/+server"), method: "DELETE", path: "/api/brand-kits/bk_x", params: { id: "bk_x" } },
];

describe("admin-only API routes", () => {
  for (const item of cases) {
    test(`${item.name}: 401 without a session, 403 for a non-admin, allowed for an admin`, async () => {
      const handler = (await item.load())[item.method];
      writes.length = 0;
      const anonymous = await statusOf(() => handler(event(null, item.method, item.path, item.body, item.params)));
      expect(anonymous).toBe(401);
      const forbidden = await handler(event(editor, item.method, item.path, item.body, item.params));
      expect(forbidden.status).toBe(403);
      expect(await forbidden.json()).toMatchObject({ error: expect.any(String) });
      // Nothing was written on behalf of the refused sessions.
      expect(writes.kinds()).toEqual([]);
      const allowed = await statusOf(() => handler(event(admin, item.method, item.path, item.body, item.params)));
      expect([401, 403]).not.toContain(allowed);
    });
  }

  test("an admin's settings reads never contain the stored API keys", async () => {
    const ai = await (await import("../apps/web/src/routes/api/settings/ai/+server")).GET(event(admin, "GET", "/api/settings/ai"));
    const aiText = await ai.text();
    expect(ai.status).toBe(200);
    expect(aiText).not.toContain(SECRET);
    expect(JSON.parse(aiText).config.hasApiKey).toBe(true);
    const transcription = await (await import("../apps/web/src/routes/api/settings/transcription/+server")).GET(event(admin, "GET", "/api/settings/transcription"));
    expect(await transcription.text()).not.toContain(SECRET);
  });

  test("delete-all runs for the admin", async () => {
    const response = await (await import("../apps/web/src/routes/api/content/+server")).DELETE(event(admin, "DELETE", "/api/content"));
    expect(response.status).toBe(200);
    expect(writes.kinds()).toContain("delete");
  });
});

describe("social accounts never expose credentials", () => {
  test("publicSocialAccount drops credentialData and masks the token", async () => {
    const { publicSocialAccount } = await import("../apps/web/src/lib/server/social-accounts");
    const account = publicSocialAccount({
      id: "sa_1", platform: "instagram", displayName: "Mokultur", externalAccountId: "1784",
      credentialData: JSON.stringify({ token: "EAAG-very-long-secret-token-value" }), credentialExpiresAt: null,
      metadata: {}, isActive: true, createdAt: new Date(), updatedAt: new Date(),
    });
    expect(JSON.stringify(account)).not.toContain("very-long-secret");
    expect("credentialData" in account).toBe(false);
    expect(account.hasToken).toBe(true);
  });
});

describe("admin-only pages", () => {
  for (const [name, load] of [
    ["/settings", () => import("../apps/web/src/routes/settings/+page.server")],
    ["/sources", () => import("../apps/web/src/routes/sources/+page.server")],
    ["/caption-profiles", () => import("../apps/web/src/routes/caption-profiles/+page.server")],
  ] as const) {
    test(`${name} sends a non-admin to the dashboard`, async () => {
      const page = await load();
      currentUsers = [editor];
      let redirected: any = null;
      try { await page.load({ locals: { user: editor }, url: new URL(name, origin) } as any); } catch (error) { redirected = error; }
      expect(redirected?.status).toBe(303);
      expect(redirected?.location).toBe("/dashboard");
    });
  }
});
