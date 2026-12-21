import { describe, expect, test } from "bun:test";
import { fakeGraph } from "./helpers/fake-graph";
import { connectMetaAccount, lookupMetaToken, MetaConnectError, META_NO_ACCOUNT } from "../apps/web/src/lib/server/meta-connect";
import { validateSocialMedia } from "../packages/shared/src/social-limits";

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
  test("lookup returns accounts without page tokens", async () => {
    const g = fakeGraph({ "GET /debug_token": debug(), "GET /me/accounts": () => pages() });
    const result = await lookupMetaToken("  Bearer USERTOKEN\n", { fetch: g.fetch, env: {} });
    expect(result).toEqual({ accounts: [{ igUserId: "178", username: "ngobrolinkultur", pageName: "Ngobrolin Kultur" }], missingScopes: [], expiresAt: "2027-01-01T00:00:00.000Z", problem: null });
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

describe("media limits", () => {
  const img = { mimeType: "image/jpeg", bytes: 200_000, width: 1080, height: 1350, duration: null, fps: null };
  test("carousel pause only for session accounts", () => {
    expect(validateSocialMedia("instagram", "carousel", [img, img], "x")[0]).toContain("Carousel Instagram sementara dimatikan");
    expect(validateSocialMedia("instagram", "carousel", [img, img], "x", { connection: "meta_token" })).toEqual([]);
  });
});
