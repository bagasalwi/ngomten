import { describe, expect, test } from "bun:test";
import { fakeGraph } from "./helpers/fake-graph";
import { cleanMetaToken, inspectMetaToken, isMetaSecret, MetaGraphError, metaGraph, MetaNetworkError, metaTokenExpiry } from "../packages/publishing/src/meta";

describe("Meta Graph client", () => {
  test("token is cleaned before use", () => {
    expect(cleanMetaToken("  Bearer EAAB\nxyz \t")).toBe("EAABxyz");
    expect(cleanMetaToken("EAAB xyz")).toBe("EAABxyz");
  });

  test("GET puts the token in the query, POST in the body", async () => {
    const g = fakeGraph({ "GET /me": () => ({ json: { id: "1" } }), "POST /178/media": () => ({ json: { id: "C1" } }) });
    const client = metaGraph("T", { fetch: g.fetch, env: {} });
    await client.get("/me", { fields: "id" });
    await client.post("/178/media", { caption: "hi" });
    expect(g.calls[0].url).toContain("access_token=T");
    expect(g.calls[0].url).toContain("/v25.0/me");
    expect(g.calls[1].url).not.toContain("access_token");
    expect(g.calls[1].body?.get("access_token")).toBe("T");
    expect(g.calls[1].body?.get("caption")).toBe("hi");
    expect(g.calls[1].contentType).toContain("application/x-www-form-urlencoded");
    const v26 = fakeGraph({ "GET /me": () => ({ json: {} }) });
    await metaGraph("T", { fetch: v26.fetch, env: { META_GRAPH_API_VERSION: "v26.0" } }).get("/me");
    expect(v26.calls[0].url).toContain("/v26.0/me");
  });

  test("Graph error becomes MetaGraphError with the token masked", async () => {
    const token = "EAAsecretTOKEN";
    const g = fakeGraph({ "GET /me": () => ({ status: 400, json: { error: { message: `Invalid OAuth access token - Cannot parse access_token ${token}`, type: "OAuthException", code: 190, error_subcode: 463, access_token: token } } }) });
    const error = await metaGraph(token, { fetch: g.fetch, env: {} }).get("/me").catch((e) => e);
    expect(error).toBeInstanceOf(MetaGraphError);
    expect(error.code).toBe(190);
    expect(error.subcode).toBe(463);
    expect(error.type).toBe("OAuthException");
    expect(error.httpStatus).toBe(400);
    expect(JSON.stringify(error.body)).not.toContain(token);
    expect(error.message).not.toContain(token);
  });

  test("network failure is MetaNetworkError", async () => {
    const g = fakeGraph({ "GET /me": () => new TypeError("fetch failed") });
    expect(await metaGraph("T", { fetch: g.fetch, env: {} }).get("/me").catch((e) => e)).toBeInstanceOf(MetaNetworkError);
  });
});

describe("token inspection", () => {
  const pages = {
    data: [
      { id: "P1", name: "Mokultur", access_token: "PAGETOKEN1", instagram_business_account: { id: "178", username: "mokultur" } },
      { id: "P2", name: "Halaman lain", access_token: "PAGETOKEN2" },
    ],
  };

  test("inspect lists linked Instagram accounts and missing scopes", async () => {
    const g = fakeGraph({
      "GET /debug_token": () => ({ json: { data: { is_valid: true, expires_at: 0, scopes: ["instagram_basic", "pages_show_list"] } } }),
      "GET /me/accounts": () => ({ json: pages }),
    });
    const report = await inspectMetaToken("T", { fetch: g.fetch, env: {} });
    expect(report.accounts).toEqual([{ igUserId: "178", username: "mokultur", pageId: "P1", pageName: "Mokultur", pageAccessToken: "PAGETOKEN1" }]);
    expect(report.expiresAt).toBeNull();
    expect(report.missingScopes).toEqual(["instagram_content_publish", "pages_read_engagement"]);
    expect(g.calls.find((c) => c.url.includes("/me/accounts"))?.url).toContain("instagram_business_account");
  });

  test("inspect still works when debug_token is refused", async () => {
    const g = fakeGraph({
      "GET /debug_token": () => ({ status: 400, json: { error: { message: "nope", code: 100 } } }),
      "GET /me/accounts": () => ({ json: pages }),
    });
    const report = await inspectMetaToken("T", { fetch: g.fetch, env: {} });
    expect(report.accounts).toHaveLength(1);
    expect(report.scopes).toEqual([]);
    expect(report.expiresAt).toBeNull();
  });

  test("expiry: a date, null for never, undefined when Meta would not say", async () => {
    const at = 1_800_000_000;
    const g = fakeGraph({ "GET /debug_token": () => ({ json: { data: { expires_at: at } } }) });
    expect((await metaTokenExpiry("T", { fetch: g.fetch, env: {} }))?.getTime()).toBe(at * 1000);
    const never = fakeGraph({ "GET /debug_token": () => ({ json: { data: { expires_at: 0 } } }) });
    expect(await metaTokenExpiry("T", { fetch: never.fetch, env: {} })).toBeNull();
    const broken = fakeGraph({ "GET /debug_token": () => ({ status: 500, json: { error: { message: "x", code: 1 } } }) });
    expect(await metaTokenExpiry("T", { fetch: broken.fetch, env: {} })).toBeUndefined();
  });

  test("meta secrets are recognised", () => {
    expect(isMetaSecret({ method: "meta_token", pageAccessToken: "a", pageId: "p", igUserId: "1", graphVersion: "v25.0" })).toBe(true);
    expect(isMetaSecret({ platform: "instagram", settings: {} })).toBe(false);
    expect(isMetaSecret(null)).toBe(false);
  });
});
