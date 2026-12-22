import { describe, expect, test } from "bun:test";
import { fakeGraph } from "./helpers/fake-graph";
import { activateFacebookPage, connectMetaAccount, lookupMetaToken, MetaConnectError, META_NO_ACCOUNT } from "../apps/web/src/lib/server/meta-connect";
import { encryptSecret } from "../packages/publishing/src/secrets";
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

/** No Facebook account in the workspace yet. */
const noFacebook = { accountRow: async () => null, disconnect: async () => {} };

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
    expect(result).toEqual({ accounts: [{ igUserId: "178", username: "ngobrolinkultur", pageName: "Ngobrolin Kultur" }], missingScopes: [], expiresAt: "2027-01-01T00:00:00.000Z", shortLived: false, problem: null, pagesWithoutInstagram: ["Halaman Lain"], scopesKnown: true, facebookReady: false });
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
      save: async (...args: any[]) => { saved.push(args); return "sa_1"; }, ...noFacebook,
    });
    expect(result).toEqual({ id: "sa_1", username: "ngobrolinkultur", expiresAt: "2027-01-01T00:00:00.000Z", facebook: "missing" });
    expect(saved).toHaveLength(1);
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
    const result = await connectMetaAccount("ws_a", "USERTOKEN", "178", { fetch: short.fetch, env: {}, now: () => NOW, save, ...noFacebook });
    expect(result.expiresAt).toBe(new Date(NOW.getTime() + 3_600_000).toISOString());
    expect(saved[0][4].credentialExpiresAt).toEqual(new Date(NOW.getTime() + 3_600_000));
    const long = fakeGraph({ "GET /debug_token": pageDebugRefused(24 * 60), "GET /me/accounts": () => pages() });
    expect((await connectMetaAccount("ws_a", "USERTOKEN", "178", { fetch: long.fetch, env: {}, now: () => NOW, save, ...noFacebook })).expiresAt).toBeNull();
  });

  test("a token without instagram_content_publish is refused", async () => {
    const g = fakeGraph({ "GET /debug_token": () => ({ json: { data: { expires_at: 0, scopes: ["instagram_basic", "pages_show_list"] } } }), "GET /me/accounts": () => pages() });
    let saved = false;
    await expect(connectMetaAccount("ws_a", "USERTOKEN", "178", { fetch: g.fetch, env: {}, save: async () => { saved = true; return "x"; } }))
      .rejects.toThrow("Token ini belum punya izin instagram_content_publish. Buat token baru dengan izin itu.");
    expect(saved).toBe(false);
  });
});

describe("the Facebook Page of a connected account", () => {
  const scopes = ["instagram_basic", "instagram_content_publish", "pages_show_list", "pages_read_engagement"];
  const debugWith = (more: string[], granular?: any[]) => () => ({ json: { data: { expires_at: 0, scopes: [...scopes, ...more], ...(granular ? { granular_scopes: granular } : {}) } } });
  const connect = async (debugAnswer: any, row: any = null) => {
    const g = fakeGraph({ "GET /debug_token": debugAnswer, "GET /me/accounts": () => pages() });
    const saved: any[] = [], disconnected: string[] = [];
    const result = await connectMetaAccount("ws_a", "USERTOKEN", "178", {
      fetch: g.fetch, env: {}, save: async (...args: any[]) => { saved.push(args); return `sa_${args[1]}`; }, accountRow: async () => row, disconnect: async (id: string) => { disconnected.push(id); },
    });
    return { result, saved, disconnected };
  };

  test("a token that may post to the Page connects both, with the same Page token", async () => {
    const { result, saved } = await connect(debugWith(["pages_manage_posts"]));
    expect(result.facebook).toBe("connected");
    expect(saved.map((args) => args[1])).toEqual(["instagram", "facebook"]);
    const [, , profile, secret, extra] = saved[1];
    expect(profile).toEqual({ username: "Ngobrolin Kultur", fullName: "Ngobrolin Kultur", userId: "P1" });
    expect(secret).toMatchObject({ method: "meta_token", pageAccessToken: "PAGETOKEN", pageId: "P1" });
    expect(extra).toEqual({ metadata: { connection: "meta_token", pageName: "Ngobrolin Kultur" }, credentialExpiresAt: null });
  });

  test("permission given for other Pages only does not count", async () => {
    expect((await connect(debugWith(["pages_manage_posts"], [{ scope: "pages_manage_posts", target_ids: ["P2"] }]))).result.facebook).toBe("missing");
    expect((await connect(debugWith(["pages_manage_posts"], [{ scope: "pages_manage_posts", target_ids: ["P1"] }]))).result.facebook).toBe("connected");
  });

  test("a Page the admin turned off stays off", async () => {
    const { result, saved } = await connect(debugWith(["pages_manage_posts"]), { id: "sa_f", status: "disconnected", externalAccountId: "P1" });
    expect(result.facebook).toBe("off");
    expect(saved).toHaveLength(1);
  });

  test("another Instagram account without the permission: the old Page is let go, never posted to by mistake", async () => {
    const { result, disconnected } = await connect(debugWith([]), { id: "sa_f", status: "active", externalAccountId: "P9" });
    expect(result.facebook).toBe("missing");
    expect(disconnected).toEqual(["sa_f"]);
    // The same Page keeps the token it had.
    expect((await connect(debugWith([]), { id: "sa_f", status: "active", externalAccountId: "P1" })).disconnected).toEqual([]);
  });

  test("Instagram stays connected when the Page could not be saved", async () => {
    const g = fakeGraph({ "GET /debug_token": debugWith(["pages_manage_posts"]), "GET /me/accounts": () => pages() });
    const result = await connectMetaAccount("ws_a", "USERTOKEN", "178", { fetch: g.fetch, env: {}, ...noFacebook, save: async (_ws, platform) => { if (platform === "facebook") throw new Error("db"); return "sa_1"; } });
    expect(result).toMatchObject({ id: "sa_1", facebook: "missing" });
  });

  const env = { SOCIAL_SECRETS_KEY: Buffer.alloc(32, 7).toString("base64") };
  const instagram = (extra: Record<string, unknown> = {}) => ({
    id: "sa_i", platform: "instagram", status: "active", username: "ngobrolinkultur", displayName: "Ngobrolin Kultur", metadata: '{"connection":"meta_token","pageName":"Ngobrolin Kultur"}',
    secretData: encryptSecret({ method: "meta_token", pageAccessToken: "PAGETOKEN", pageId: "P1", igUserId: "178", graphVersion: "v26.0" }, env), ...extra,
  });
  const activate = (row: any, debugAnswer: any = debugWith(["pages_manage_posts"])) => {
    const g = fakeGraph({ "GET /debug_token": debugAnswer });
    const saved: any[] = [];
    return { saved, run: activateFacebookPage("ws_a", { fetch: g.fetch, env, save: async (...args: any[]) => { saved.push(args); return "sa_f"; }, accountRow: async (_ws: string, platform: string) => (platform === "instagram" ? row : { id: "sa_f", status: "disconnected", externalAccountId: "P1" }) }) };
  };

  test("Aktifkan uses the stored token, also for a Page that was turned off", async () => {
    const { saved, run } = activate(instagram());
    expect(await run).toEqual({ id: "sa_f", pageName: "Ngobrolin Kultur" });
    expect(saved[0][1]).toBe("facebook");
  });

  test("Aktifkan says what is missing", async () => {
    await expect(activate(instagram(), debugWith([])).run).rejects.toThrow("Token yang tersimpan belum punya izin pages_manage_posts");
    await expect(activate(instagram({ metadata: '{"connection":"session"}' })).run).rejects.toThrow("Hubungkan Instagram dengan token Meta dulu");
    await expect(activate(null).run).rejects.toThrow("Hubungkan Instagram dengan token Meta dulu");
    await expect(activate(instagram(), () => ({ status: 400, json: { error: { message: "x", code: 190 } } })).run).rejects.toThrow("tidak bisa diperiksa");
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
