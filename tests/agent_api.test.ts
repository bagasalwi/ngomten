import { beforeEach, describe, expect, test } from "bun:test";
import { useFakeDb } from "./helpers/fake-db";
import { workspaceLocals } from "./helpers/workspace-locals";

// Token API (0046) and the write API agents use (spec 7 Nov 2026, points 5–7).
let tokenRows: any[] = [];
let userRows: any[] = [];
let memberRows: any[] = [];
let workspaceRows: any[] = [];
/** Successive answers for selects on contents (each lookup takes the next); then contentRows. */
let contentQueue: any[][] = [];
let contentRows: any[] = [];
let outputRows: any[] = [];
let captionRows: any[] = [];
const fake = useFakeDb((table) => {
  if (table === fake.schema.apiTokens) return tokenRows;
  if (table === fake.schema.users) return userRows;
  if (table === fake.schema.workspaceMembers) return memberRows;
  if (table === fake.schema.workspaces) return workspaceRows;
  if (table === fake.schema.contents) return contentQueue.length ? contentQueue.shift()! : contentRows;
  if (table === fake.schema.contentOutputs) return outputRows.map((row) => ({ output: row, ...row }));
  if (table === fake.schema.captions) return captionRows;
  return [];
});

const tokens = await import("../apps/web/src/lib/server/api-tokens");
const { handle } = await import("../apps/web/src/hooks.server");
const batchRoute = await import("../apps/web/src/routes/api/content/batch/+server");
const contentRoute = await import("../apps/web/src/routes/api/content/+server");
const outputRoute = await import("../apps/web/src/routes/api/content/[id]/outputs/[outputId]/+server");
const captionRoute = await import("../apps/web/src/routes/api/content/[id]/captions/[captionId]/+server");
const bulkRoute = await import("../apps/web/src/routes/api/content/bulk/+server");
const { contentEngine } = await import("../packages/content-engine/src/index");

const writesOf = (kind: string, table: unknown) => fake.writes.filter((write) => write.kind === kind && write.table === table);
const audits = () => writesOf("insert", fake.schema.auditLogs).map((write) => write.data as any);
const agentLocals = (scopes = ["content:read", "content:write", "render"]) => ({ ...workspaceLocals(), apiToken: { id: "tok_1", name: "OpenBot", scopes } });

beforeEach(() => {
  fake.writes.length = 0;
  tokenRows = []; userRows = []; memberRows = []; workspaceRows = []; contentQueue = []; contentRows = []; outputRows = []; captionRows = [];
});

describe("token scopes", () => {
  test("each path and method needs one scope; other paths none", () => {
    expect(tokens.requiredScope("GET", "/api/content")).toBe("content:read");
    expect(tokens.requiredScope("POST", "/api/content/batch")).toBe("content:write");
    expect(tokens.requiredScope("PATCH", "/api/content/cnt_1/outputs/out_1")).toBe("content:write");
    expect(tokens.requiredScope("POST", "/api/content/cnt_1/outputs/out_1/render")).toBe("render");
    expect(tokens.requiredScope("POST", "/api/outputs/out_1/render")).toBe("render");
    expect(tokens.requiredScope("DELETE", "/api/content/cnt_1")).toBe("delete");
    expect(tokens.requiredScope("DELETE", "/api/content/cnt_1/captions/generations/g1")).toBe("content:write");
    // Batalkan render: stopping a render needs the same permission as starting one.
    expect(tokens.requiredScope("DELETE", "/api/outputs/out_1/render")).toBe("render");
    expect(tokens.requiredScope("POST", "/api/outputs/out_1/duplicate")).toBe("content:write");
    expect(tokens.requiredScope("POST", "/api/outputs/out_1/publish")).toBe("publish");
    expect(tokens.requiredScope("GET", "/api/outputs/out_1/publish")).toBe("publish");
    expect(tokens.requiredScope("POST", "/api/api-tokens")).toBeNull();
    expect(tokens.requiredScope("GET", "/api/members")).toBeNull();
    expect(tokens.requiredScope("PUT", "/api/settings")).toBeNull();
  });
  test("tokens are ngt_ + 40 characters, stored as sha256; older msk_ tokens still count; delete and publish are not default", () => {
    const { token, hash, prefix } = tokens.generateToken();
    expect(token).toMatch(/^ngt_[A-Za-z0-9]{40}$/);
    expect(tokens.looksLikeToken(token)).toBe(true);
    expect(tokens.looksLikeToken(`msk_${token.slice(4)}`)).toBe(true);
    expect(tokens.looksLikeToken(`xyz_${token.slice(4)}`)).toBe(false);
    expect(hash).toBe(tokens.hashToken(token));
    expect(prefix).toBe(token.slice(0, 10));
    expect(tokens.parseScopes(undefined)).toEqual({ scopes: ["content:read", "content:write", "render"] });
    expect(tokens.parseScopes(["publish", "content:read"])).toEqual({ scopes: ["content:read", "publish"] });
    expect(tokens.parseScopes(["admin"])).toMatchObject({ error: expect.any(String) });
    expect(tokens.parseScopes([])).toMatchObject({ error: expect.any(String) });
  });
});

describe("hooks: Authorization: Bearer", () => {
  const { token, hash } = tokens.generateToken();
  const call = (method: string, path: string, value = token) => {
    const url = new URL(`http://local${path}`);
    const event: any = { request: new Request(url, { method, headers: { authorization: `Bearer ${value}` } }), url, cookies: { get: () => undefined, set() {}, delete() {} }, locals: {} };
    return handle({ event, resolve: async (resolved: any) => new Response(JSON.stringify({ user: resolved.locals.user?.id, workspace: resolved.locals.workspace?.id, token: resolved.locals.apiToken?.name }), { status: 200 }) } as any).then((response) => ({ response, event }));
  };
  const live = () => {
    tokenRows = [{ id: "tok_1", name: "OpenBot", tokenHash: hash, scopes: JSON.stringify(["content:read", "content:write"]), workspaceId: "ws_mokultur", userId: "usr_admin", revokedAt: null, lastUsedAt: null }];
    userRows = [{ id: "usr_admin", username: "admin", name: "Admin", email: "a@example.invalid", role: "editor", sessionVersion: 1 }];
    memberRows = [{ workspaceId: "ws_mokultur", role: "admin" }];
    workspaceRows = [{ id: "ws_mokultur", name: "Mokultur", slug: "mokultur" }];
  };
  test("a live token acts as its owner in its workspace, and writes are audited with its name", async () => {
    live();
    const { response } = await call("PATCH", "/api/content/cnt_1");
    expect(response.status).toBe(200);
    expect(await response.json()).toEqual({ user: "usr_admin", workspace: "ws_mokultur", token: "OpenBot" });
    expect(audits().at(-1)).toMatchObject({ eventType: "api.request", entityType: "api_token", entityId: "tok_1", details: { method: "PATCH", path: "/api/content/cnt_1", status: 200, tokenName: "OpenBot", contentId: "cnt_1" } });
  });
  test("reads are not audited; a missing scope or another path is 403; a revoked token 401", async () => {
    live();
    await call("GET", "/api/content");
    expect(audits().filter((row) => row.eventType === "api.request")).toEqual([]);
    expect((await call("DELETE", "/api/content/cnt_1")).response.status).toBe(403);
    expect((await call("GET", "/api/members")).response.status).toBe(403);
    tokenRows[0].revokedAt = new Date();
    expect((await call("GET", "/api/content")).response.status).toBe(401);
    expect((await call("GET", "/api/content", "ngt_short")).response.status).toBe(401);
  });
  test("an owner who left the workspace stops the token", async () => {
    live();
    memberRows = [];
    workspaceRows = [];
    expect((await call("GET", "/api/content")).response.status).toBe(403);
  });
});

describe("POST /api/content/batch", () => {
  const post = (urls: unknown[], locals: any = agentLocals()) => batchRoute.POST({ locals, request: new Request("http://local", { method: "POST", body: JSON.stringify({ urls }) }) } as any).then((response) => response.json(), (thrown: any) => thrown);
  test("70 links with 13 duplicates: 57 new contents, 13 duplicates with the old ids", async () => {
    let next = 0;
    const createFromSource = contentEngine.createFromSource;
    (contentEngine as any).createFromSource = async ({ sourceUrl }: any) => ({ created: true, content: { id: `cnt_new_${++next}`, sourceUrl } });
    try {
      const fresh = Array.from({ length: 57 }, (_, index) => `https://x.com/someone/status/${100000 + index}`);
      const before = Array.from({ length: 8 }, (_, index) => `https://twitter.com/old/status/${900000 + index}`);
      const repeats = [fresh[0], fresh[1].replace("x.com", "twitter.com"), `${fresh[2]}?s=20`, fresh[3], fresh[4]];
      // Each lookup of a not-yet-seen link reads contents once: the 8 old links exist already.
      const urls = [...before, ...fresh, ...repeats];
      contentQueue = [...before.map((_, index) => [{ id: `cnt_old_${index}`, deletedAt: index === 0 ? new Date() : null }]), ...fresh.map(() => [])];
      const result = await post(urls);
      expect(urls).toHaveLength(70);
      expect(result.created).toHaveLength(57);
      expect(result.duplicates).toHaveLength(13);
      expect(result.failed).toEqual([]);
      expect(result.duplicates[0]).toEqual({ url: before[0], contentId: "cnt_old_0", inTrash: true, sameBatch: false });
      expect(result.duplicates.slice(8).map((row: any) => row.contentId)).toEqual(["cnt_new_1", "cnt_new_2", "cnt_new_3", "cnt_new_4", "cnt_new_5"]);
      expect(result.duplicates.slice(8).every((row: any) => row.sameBatch)).toBe(true);
    } finally {
      (contentEngine as any).createFromSource = createFromSource;
    }
  });
  test("unsupported links and articles fail without stopping the rest; limits", async () => {
    const result = await post(["bukan link", "https://variety.com/2026/film/news/x-123/"]);
    expect(result.failed.map((row: any) => row.url)).toEqual(["bukan link", "https://variety.com/2026/film/news/x-123/"]);
    expect((await post([])).status).toBe(400);
    expect((await post(Array.from({ length: 101 }, (_, index) => `https://x.com/a/status/${index}`))).status).toBe(400);
  });
});

describe("POST /api/content as an agent", () => {
  test("{ sourceUrl } of a link that already has a content is 409 with its id", async () => {
    contentRows = [{ id: "cnt_old", workspaceId: "ws_mokultur", sourceKey: "x:123", deletedAt: null }];
    const response = await contentRoute.POST({ locals: agentLocals(), request: new Request("http://local", { method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify({ sourceUrl: "https://x.com/a/status/123" }) }) } as any).catch((thrown: any) => thrown);
    expect(response.status).toBe(409);
    expect(await response.json()).toMatchObject({ error: "Duplicate", contentId: "cnt_old", inTrash: false });
  });
  test("a typo in contentType or origin is an error for agents", async () => {
    const send = (body: unknown) => contentRoute.POST({ locals: agentLocals(), request: new Request("http://local", { method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify(body) }) } as any).catch((thrown: any) => thrown);
    expect((await send({ sourceUrl: "https://x.com/a/status/1", contentType: "berita" })).status).toBe(400);
    expect((await send({ sourceUrl: "https://x.com/a/status/1", origin: "resmi banget" })).status).toBe(400);
  });
});

describe("PATCH /api/content/<id>/outputs/<outputId>", () => {
  const patch = (body: unknown, locals: any = agentLocals()) => outputRoute.PATCH({ params: { id: "cnt_1", outputId: "out_1" }, locals, request: new Request("http://local", { method: "PATCH", body: JSON.stringify(body) }) } as any).catch((thrown: any) => thrown);
  beforeEach(() => {
    contentRows = [{ id: "cnt_1", workspaceId: "ws_mokultur", title: "Judul AI lama", titleLocked: false, deletedAt: null }];
    outputRows = [{ id: "out_1", contentId: "cnt_1", status: "rendered", config: { headline: "Lama", category: "ANIME", source: "© A" } }];
  });
  test("sets headline, category, source and tagline; the render goes stale; audited before/after with the token", async () => {
    const response = await patch({ headline: "Nami **Cemburu**", category: "NEWS", taglineCopy: "KNOW YOUR CULTURE" });
    expect(response.status).toBe(200);
    expect(writesOf("update", fake.schema.contentOutputs)[0].data).toMatchObject({ status: "ready", config: { headline: "Nami **Cemburu**", category: "NEWS", taglineCopy: "KNOW YOUR CULTURE", source: "© A" } });
    // The content's name is synced from the first output's headline (0045); the fake db keeps the
    // stored config, so the sync reads "Lama" here (content_title_sync.test.ts covers the rest).
    expect(writesOf("update", fake.schema.contents).map((write) => write.data)).toContainEqual({ title: "Lama" });
    expect(audits()[0]).toMatchObject({ eventType: "output.fields_changed", details: { outputId: "out_1", before: { headline: "Lama", category: "ANIME", taglineCopy: null }, after: { headline: "Nami **Cemburu**", category: "NEWS" }, actor: { type: "agent", tokenName: "OpenBot" } } });
  });
  test("unknown fields and non-text are refused", async () => {
    expect((await patch({ config: {} })).status).toBe(400);
    expect((await patch({ headline: 5 })).status).toBe(400);
    expect((await patch({})).status).toBe(400);
  });
});

describe("PATCH /api/content/<id>/captions/<captionId>", () => {
  test("makes a new version from the parts; the old one stays", async () => {
    contentRows = [{ id: "cnt_1", workspaceId: "ws_mokultur", deletedAt: null }];
    captionRows = [{ id: "cap_1", contentId: "cnt_1", profileId: null, profileVersion: null, structuredContent: { headline: "Judul", hook: "Pembuka lama.", body: "Isi.", metadata: {}, engagement: "Gimana menurutmu?", copyright: [], disclaimer: "", hashtags: ["#anime"], renderedCaption: "" }, renderedContent: "## Judul\n\nPembuka lama.\n\nIsi.\n\nGimana menurutmu?\n\n#anime" }];
    const response = await captionRoute.PATCH({ params: { id: "cnt_1", captionId: "cap_1" }, locals: agentLocals(), request: new Request("http://local", { method: "PATCH", body: JSON.stringify({ hook: "Pembuka baru.", hashtags: ["#anime", "#frieren"] }) }) } as any);
    expect(response.status).toBe(201);
    const [inserted] = writesOf("insert", fake.schema.captions);
    expect((inserted.data as any).renderedContent).toContain("Pembuka baru.");
    expect((inserted.data as any).generationMetadata).toMatchObject({ editedFrom: "cap_1", editedParts: ["hook", "hashtags"] });
    expect(writesOf("update", fake.schema.captions)).toEqual([]);
    expect(audits()[0]).toMatchObject({ eventType: "caption.edited", details: { before: { captionId: "cap_1" } } });
    const bad = await captionRoute.PATCH({ params: { id: "cnt_1", captionId: "cap_1" }, locals: agentLocals(), request: new Request("http://local", { method: "PATCH", body: JSON.stringify({ renderedContent: "x" }) }) } as any).catch((thrown: any) => thrown);
    expect(bad.status).toBe(400);
  });
});

describe("POST /api/content/bulk", () => {
  const bulk = (body: unknown, locals: any = agentLocals()) => bulkRoute.POST({ locals, request: new Request("http://local", { method: "POST", body: JSON.stringify(body) }) } as any).then((response) => response.json(), (thrown: any) => thrown);
  test("set-category on every output of each content; unknown ids are reported", async () => {
    contentRows = [{ id: "cnt_1", workspaceId: "ws_mokultur" }];
    outputRows = [{ id: "out_1", contentId: "cnt_1", status: "ready", config: { category: "ANIME" } }];
    const result = await bulk({ ids: ["cnt_1", "cnt_x"], action: "set-category", params: { category: "NEWS" } });
    expect(result.results).toEqual([{ id: "cnt_1", ok: true, outputsChanged: 1 }, { id: "cnt_x", ok: false, error: "Konten tidak ditemukan." }]);
  });
  test("render needs the render scope; actions and params are checked", async () => {
    expect((await bulk({ ids: ["cnt_1"], action: "render" }, agentLocals(["content:write"]))).status).toBe(403);
    expect((await bulk({ ids: ["cnt_1"], action: "publish" })).status).toBe(400);
    expect((await bulk({ ids: ["cnt_1"], action: "set-type", params: { contentType: "berita" } })).status).toBe(400);
  });
  test("render starts server renders and skips rendered outputs", async () => {
    contentRows = [{ id: "cnt_1", workspaceId: "ws_mokultur" }];
    outputRows = [{ id: "out_v", contentId: "cnt_1", type: "video", status: "ready" }, { id: "out_done", contentId: "cnt_1", type: "video", status: "rendered" }];
    const result = await bulk({ ids: ["cnt_1"], action: "render" });
    expect(result.results[0].started.map((row: any) => row.outputId)).toEqual(["out_v"]);
    expect(result.results[0].skipped).toEqual([{ outputId: "out_done", reason: "sudah dirender" }]);
    expect(writesOf("insert", fake.schema.jobs)[0].data).toMatchObject({ type: "video.render", payload: { outputId: "out_v" } });
  });
});
