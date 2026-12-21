import { describe, expect, test } from "bun:test";
import { fakeGraph } from "./helpers/fake-graph";
import { connectMetaAccount, lookupMetaToken, MetaConnectError, META_NO_ACCOUNT } from "../apps/web/src/lib/server/meta-connect";
import { validateSocialMedia } from "../packages/shared/src/social-limits";
import { connectedMetadata, connectionOf } from "../apps/web/src/lib/server/social-accounts";

const pages = (withIg = true) => ({
  json: {
    data: [
      { id: "P1", name: "Ngobrolin Kultur", access_token: "PAGETOKEN", ...(withIg ? { instagram_business_account: { id: "178", username: "ngobrolinkultur" } } : {}) },
      { id: "P2", name: "Halaman Lain", access_token: "OTHERPAGE" },
    ],
  },
});
const debug = (expires = 1_798_761_600) => () => ({ json: { data: { is_valid: true, expires_at: expires, scopes: ["instagram_basic", "instagram_content_publish", "pages_show_list", "pages_read_engagement"] } } });

describe("connecting with a Meta token", () => {
  test("lookup says which Pages have no Instagram account, and when the permissions could not be read", async () => {
    const g = fakeGraph({ "GET /debug_token": () => ({ status: 400, json: { error: { message: "no", code: 100 } } }), "GET /me/accounts": () => pages(false) });
    const result = await lookupMetaToken("USERTOKEN", { fetch: g.fetch, env: {} });
    expect(result.pagesWithoutInstagram).toEqual(["Ngobrolin Kultur", "Halaman Lain"]);
    expect(result.scopesKnown).toBe(false);
    expect(result.missingScopes).toEqual([]);
  });

  test("lookup returns accounts without page tokens", async () => {
    const g = fakeGraph({ "GET /debug_token": debug(), "GET /me/accounts": () => pages() });
    const result = await lookupMetaToken("  Bearer USERTOKEN\n", { fetch: g.fetch, env: {}, now: () => new Date("2026-12-21T10:00:00Z") });
    expect(result).toEqual({ accounts: [{ igUserId: "178", username: "ngobrolinkultur", pageName: "Ngobrolin Kultur" }], missingScopes: [], expiresAt: "2027-01-01T00:00:00.000Z", shortLived: false, problem: null, pagesWithoutInstagram: ["Halaman Lain"], scopesKnown: true });
    expect(JSON.stringify(result)).not.toContain("PAGETOKEN");
    expect(g.calls[0].url).toContain("access_token=USERTOKEN");
  });

  test("lookup with no linked account explains why", async () => {
    const g = fakeGraph({ "GET /debug_token": () => ({ json: { data: { expires_at: 0, scopes: ["pages_show_list"] } } }), "GET /me/accounts": () => pages(false) });
    const result = await lookupMetaToken("USERTOKEN", { fetch: g.fetch, env: {} });
    expect(result.accounts).toEqual([]);
    expect(result.problem).toBe(META_NO_ACCOUNT);
    expect(result.missingScopes).toEqual(["instagram_basic", "instagram_content_publish", "pages_read_engagement"]);
    expect(result.expiresAt).toBeNull();
  });

  test("connect picks the chosen account and stores a meta secret", async () => {
    const g = fakeGraph({ "GET /debug_token": debug(), "GET /me/accounts": () => pages() });
    const saved: any[] = [];
    const result = await connectMetaAccount("ws_a", "USERTOKEN", "178", {
      fetch: g.fetch, env: {},
      save: async (...args: any[]) => { saved.push(args); return "sa_1"; },
    });
    expect(result).toEqual({ id: "sa_1", username: "ngobrolinkultur", expiresAt: "2027-01-01T00:00:00.000Z" });
    const [workspaceId, platform, profile, secret, extra] = saved[0];
    expect([workspaceId, platform]).toEqual(["ws_a", "instagram"]);
    expect(profile).toEqual({ username: "ngobrolinkultur", fullName: "Ngobrolin Kultur", userId: "178" });
    expect(secret).toEqual({ method: "meta_token", pageAccessToken: "PAGETOKEN", pageId: "P1", igUserId: "178", graphVersion: "v25.0" });
    expect(extra).toEqual({ metadata: { connection: "meta_token", pageName: "Ngobrolin Kultur" }, credentialExpiresAt: new Date("2027-01-01T00:00:00.000Z") });
    // The expiry is the Page token's, asked with the Page token itself.
    expect(g.calls.some((c) => c.url.includes("input_token=PAGETOKEN"))).toBe(true);
  });

  test("connect refuses an id the token doesn't reach", async () => {
    const g = fakeGraph({ "GET /debug_token": debug(), "GET /me/accounts": () => pages() });
    let saved = false;
    const attempt = connectMetaAccount("ws_a", "USERTOKEN", "999", { fetch: g.fetch, env: {}, save: async () => { saved = true; return "x"; } });
    await expect(attempt).rejects.toThrow(MetaConnectError);
    await expect(connectMetaAccount("ws_a", "USERTOKEN", "999", { fetch: g.fetch, env: {} })).rejects.toThrow("Akun Instagram itu tidak ada di token ini.");
    expect(saved).toBe(false);
  });
});

describe("connecting with a Meta token: what can go wrong", () => {
  const NOW = new Date("2026-12-21T10:00:00Z");
  const userExpiry = (hours: number) => () => ({ json: { data: { expires_at: Math.floor(NOW.getTime() / 1000) + hours * 3600, scopes: ["instagram_basic", "instagram_content_publish", "pages_show_list", "pages_read_engagement"] } } });
  // debug_token answers for the user token, and refuses when asked about the Page token.
  const pageDebugRefused = (hours: number) => (call: any) => call.url.includes("input_token=PAGETOKEN")
    ? { status: 400, json: { error: { message: "Invalid", code: 190 } } }
    : userExpiry(hours)();

  test("a short user token is flagged at lookup", async () => {
    const g = fakeGraph({ "GET /debug_token": userExpiry(1), "GET /me/accounts": () => pages() });
    expect((await lookupMetaToken("USERTOKEN", { fetch: g.fetch, env: {}, now: () => NOW })).shortLived).toBe(true);
    const long = fakeGraph({ "GET /debug_token": userExpiry(24 * 60), "GET /me/accounts": () => pages() });
    expect((await lookupMetaToken("USERTOKEN", { fetch: long.fetch, env: {}, now: () => NOW })).shortLived).toBe(false);
  });

  test("Page token expiry unknown: a short user token's end is kept, never 'does not expire'", async () => {
    const saved: any[] = [];
    const save = async (...args: any[]) => { saved.push(args); return "sa_1"; };
    const short = fakeGraph({ "GET /debug_token": pageDebugRefused(1), "GET /me/accounts": () => pages() });
    const result = await connectMetaAccount("ws_a", "USERTOKEN", "178", { fetch: short.fetch, env: {}, now: () => NOW, save });
    expect(result.expiresAt).toBe(new Date(NOW.getTime() + 3_600_000).toISOString());
    expect(saved[0][4].credentialExpiresAt).toEqual(new Date(NOW.getTime() + 3_600_000));
    const long = fakeGraph({ "GET /debug_token": pageDebugRefused(24 * 60), "GET /me/accounts": () => pages() });
    expect((await connectMetaAccount("ws_a", "USERTOKEN", "178", { fetch: long.fetch, env: {}, now: () => NOW, save })).expiresAt).toBeNull();
  });

  test("a token without instagram_content_publish is refused", async () => {
    const g = fakeGraph({ "GET /debug_token": () => ({ json: { data: { expires_at: 0, scopes: ["instagram_basic", "pages_show_list"] } } }), "GET /me/accounts": () => pages() });
    let saved = false;
    await expect(connectMetaAccount("ws_a", "USERTOKEN", "178", { fetch: g.fetch, env: {}, save: async () => { saved = true; return "x"; } }))
      .rejects.toThrow("Token ini belum punya izin instagram_content_publish. Buat token baru dengan izin itu.");
    expect(saved).toBe(false);
  });
});

describe("account metadata when connecting", () => {
  test("switching to a session keeps Facebook Pages, drops the token's marks", () => {
    const stored = JSON.stringify({ facebookPages: [{ id: "12345", name: "P" }], connection: "meta_token", pageName: "Ngobrolin Kultur", storyUnsupported: true });
    expect(connectedMetadata(stored)).toEqual({ facebookPages: [{ id: "12345", name: "P" }], connection: "session" });
  });
  test("connecting with a token clears storyUnsupported and records the Page", () => {
    expect(connectedMetadata({ facebookLast: "", storyUnsupported: true, connection: "session" }, { connection: "meta_token", pageName: "Ngobrolin Kultur" }))
      .toEqual({ facebookLast: "", connection: "meta_token", pageName: "Ngobrolin Kultur" });
  });
  test("the connection is read from stored JSON text or an object", () => {
    expect(connectionOf('{"connection":"meta_token"}')).toBe("meta_token");
    expect(connectionOf({ connection: "meta_token" })).toBe("meta_token");
    expect(connectionOf(null)).toBe("session");
    expect(connectionOf("not json")).toBe("session");
  });
});

describe("media limits", () => {
  const img = { mimeType: "image/jpeg", bytes: 200_000, width: 1080, height: 1350, duration: null, fps: null };
  test("carousel pause only for session accounts", () => {
    expect(validateSocialMedia("instagram", "carousel", [img, img], "x")[0]).toContain("Carousel Instagram sementara dimatikan");
    expect(validateSocialMedia("instagram", "carousel", [img, img], "x", { connection: "meta_token" })).toEqual([]);
  });
});
