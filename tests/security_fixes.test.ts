import { afterAll, beforeAll, describe, expect, test } from "bun:test";
import { useFakeDb } from "./helpers/fake-db";
import * as engine from "../packages/template-engine/src/index";
import { renderSlideHtml } from "../apps/image-renderer/src/templates/editorial-v1";
import { generateNewsOverlayHtml, newsOverlayOptions, resolveNewsRender } from "../apps/video-renderer/src/news-overlay";
import { clientAddress, loginThrottled, aiAssistLimited } from "../apps/web/src/lib/server/rate-limit";
import { isHttpsRequest, sessionSecret, createSessionToken, verifySessionToken } from "../apps/web/src/lib/server/auth";
import { normalizeStorageKey } from "../apps/web/src/lib/server/storage-response";
import { isPrivateAddress, parseIPv6, publicFetch, resolvePublicUrl, PublicUrlError } from "../packages/shared/src/public-fetch";

process.env.SESSION_SECRET ||= "test-session-secret-fixes";

let rows: Record<string, any[]> = {};
const fake = useFakeDb((table) => {
  if (table === fake.schema.contentOutputs) return rows.outputs || [];
  if (table === fake.schema.carouselSlides) return rows.slides || [];
  if (table === fake.schema.contents) return rows.contents || [];
  if (table === fake.schema.users) return rows.users || [];
  if (table === fake.schema.templates) return rows.templates || [];
  if (table === fake.schema.workspaceTemplates) return rows.workspaceTemplates || [];
  if (table === fake.schema.workspaceMembers) return rows.members || [];
  return [];
});
const locals = { user: { id: "usr_1", role: "editor" }, workspace: { id: "ws_1", name: "W", slug: "w" }, membership: { workspaceId: "ws_1", role: "creator", viaAppAdmin: false }, workspaces: [] };
const scoped = <T extends Record<string, unknown>>(key: string, row: T) => ({ ...row, [key]: row });
const jsonRequest = (method: string, url: string, body: unknown) => new Request(`http://localhost${url}`, { method, headers: { "content-type": "application/json", origin: "http://localhost" }, body: JSON.stringify(body) });
const INJECTION = "red;}</style><script>alert(1)</script>";

describe("colours and images that reach renderer HTML", () => {
  test("hex colours and transparent only", () => {
    for (const ok of ["#FFF", "#ffff", "#A51D2D", "#A51D2D80", "transparent"]) expect(engine.isSafeCssColor(ok)).toBe(true);
    for (const bad of ["red", "#GGGGGG", "#12345", "rgba(0,0,0,1)", INJECTION, "", 5, null, ["#FFF"]]) expect(engine.isSafeCssColor(bad)).toBe(false);
  });

  test("output config: bad colours are dropped (nested too), everything else stays", () => {
    const { config, dropped } = engine.sanitizeConfigColors({
      headlineColor: INJECTION, categoryBg: "#F1FF32", subtitleColor: "", badgeInk: "url(x)", rankingValueStroke: 4, link: "https://example.com/a",
      editorialStyle: { headline: { color: "expression(alert(1))", fontSize: 40 } }, layerDoc: { layers: [{ fill: "transparent", stroke: "#000000" }] }, accentColor: ["#FFF"],
    });
    expect(dropped.sort()).toEqual(["accentColor", "badgeInk", "editorialStyle.headline.color", "headlineColor"]);
    expect(config).toEqual({ categoryBg: "#F1FF32", subtitleColor: "", rankingValueStroke: 4, link: "https://example.com/a", editorialStyle: { headline: { fontSize: 40 } }, layerDoc: { layers: [{ fill: "transparent", stroke: "#000000" }] } });
  });

  test("every built-in colour field is recognised and its default is accepted", () => {
    const fields = [...engine.REELS_CARD_FIELDS, ...engine.MUSIC_LYRICS_FIELDS, ...engine.HIGHLIGHT_FIELDS, ...Object.values(engine.REELS_DESIGN_FIELDS).flat(), ...Object.values(engine.MUSIC_LAYOUT_FIELDS).flat()] as Array<{ key: string; type: string; default?: unknown }>;
    const colors = fields.filter((field) => field.type === "color");
    expect(colors.length).toBeGreaterThan(20);
    for (const field of colors) expect([field.key, engine.isColorKey(field.key), engine.isSafeCssColor(field.default)]).toEqual([field.key, true, true]);
    const defaults = [engine.REELS_CARD_DEFAULTS, engine.MUSIC_LYRICS_DEFAULTS, engine.HIGHLIGHT_DEFAULTS, ...Object.values(engine.REELS_DESIGN_DEFAULTS), ...Object.values(engine.MUSIC_LAYOUT_DEFAULTS), ...Object.values(engine.TEMPLATE_DESIGN_DEFAULTS)];
    for (const config of defaults) expect(engine.sanitizeConfigColors(config).dropped).toEqual([]);
  });

  test("resolvers fall back to the template colour; validators still report the bad value", () => {
    expect(engine.resolveReelsCard({ headlineColor: INJECTION }).headlineColor).toBe(engine.REELS_CARD_DEFAULTS.headlineColor);
    expect(engine.resolveHighlight({ labelColor: INJECTION }).labelColor).toBe(engine.HIGHLIGHT_DEFAULTS.labelColor);
    expect(engine.resolveMusicLyrics({ titleColor: INJECTION }).titleColor).toBe(engine.MUSIC_LYRICS_DEFAULTS.titleColor);
    expect(engine.validateReelsCard({ headlineColor: INJECTION })).toContain("warna");
    expect(engine.validateHighlight({ labelColor: INJECTION })).not.toBeNull();
    expect(engine.validateReelsDesign({ layoutStyle: "reels-quote", accentColor: INJECTION })).toContain("hex");
    for (const html of [engine.renderHighlightHtml({ labelColor: INJECTION, headlineColor: INJECTION }), engine.renderReelsCardHtml({ categoryBg: INJECTION, footerColor: INJECTION })]) {
      expect(html).not.toContain("<script>");
      expect(html).not.toContain(INJECTION);
    }
    expect(engine.resolveTemplateConfig("tmpl_news_split_card", { cardBg: INJECTION }, { headlineColor: INJECTION }).headlineColor).not.toBe(INJECTION);
  });

  test("news overlays: config colours and numbers cannot break out of the HTML", () => {
    const config = { layoutStyle: "split", headline: "Judul", subtitle: "Sub", showSubtitle: true, subtitleColor: INJECTION, headlineColor: INJECTION, categoryBg: INJECTION, cardBg: INJECTION, headlineSize: "48px;}</style><script>x()</script>", width: "1080:x" };
    const resolved = resolveNewsRender(config, "Out");
    expect(resolved.width).toBe(1080);
    for (const layoutStyle of ["split", "breaking-bottom", "cinematic", "headline-top", "mokultur-white"]) {
      const html = generateNewsOverlayHtml(newsOverlayOptions(resolveNewsRender({ ...config, layoutStyle }, "Out")));
      expect([layoutStyle, html.includes("<script>")]).toEqual([layoutStyle, false]);
      // Called directly (previews) the sink checks again.
      const direct = generateNewsOverlayHtml({ ...newsOverlayOptions(resolveNewsRender({ layoutStyle, headline: "**A** B", subtitle: "S", showSubtitle: true }, "Out")), subtitleColor: INJECTION, headlineColor: INJECTION, categoryBg: INJECTION, headlineSize: INJECTION as any });
      expect([layoutStyle, direct.includes("<script>")]).toEqual([layoutStyle, false]);
    }
  });

  test("Editorial V1: the image is a known source, escaped; theme colours are hex", () => {
    const html = renderSlideHtml("cover", { slideNumber: 1, totalSlides: 2, data: { title: "T", image: "x');}</style><script>alert(1)</script>" }, theme: { primaryColor: INJECTION } });
    expect(html).not.toContain("<script>");
    expect(html).not.toContain("url('x')");
    const ok = renderSlideHtml("textImage", { slideNumber: 2, totalSlides: 2, data: { heading: "H", image: "/api/storage/content/c1/source/a.jpg" } });
    expect(ok).toContain('<img src="/api/storage/content/c1/source/a.jpg"');
    const routed = renderSlideHtml("cover", { slideNumber: 1, totalSlides: 1, data: { image: "http://mokusocial-render.invalid/content/a.jpg" }, imageSources: { renderOrigin: "http://mokusocial-render.invalid" } });
    expect(routed).toContain("url(&quot;http://mokusocial-render.invalid/content/a.jpg&quot;)");
    for (const bad of ["javascript:alert(1)", "https://evil.example/x.png", "/api/storage/../.env", "data:text/html;base64,PHNjcmlwdD4="]) expect(engine.safeRenderImageSrc(bad, { renderOrigin: "http://mokusocial-render.invalid" })).toBe("");
  });

  test("slide image slots hold content images or Mokusocial files", () => {
    expect(engine.validateSlideImageReferences({ image: "ast_123_ab", secondaryImage: "/api/storage/content/c/source/a.png", tertiaryImage: "" })).toBeNull();
    for (const image of ["https://evil.example/a.png", "x');}</style>", "/api/storage/../x", "data:image/png;base64,AAAA", { src: "a" }]) {
      expect(engine.validateSlideImageReferences({ image })).toContain("Gambar slide");
    }
  });
});

describe("output and slide routes", () => {
  test("PATCH output: templateId must be a string; bad colours are dropped before saving", async () => {
    const { PATCH } = await import("../apps/web/src/routes/api/outputs/[id]/+server");
    rows = { outputs: [scoped("output", { id: "out_1", contentId: "cnt_1", templateId: null, status: "draft", type: "video", config: {} })] };
    for (const templateId of [{ id: "x" }, "", 5, null]) {
      const response = await PATCH({ locals, params: { id: "out_1" }, request: jsonRequest("PATCH", "/api/outputs/out_1", { templateId }) } as any);
      expect([templateId, response.status]).toEqual([templateId, 400]);
    }
    fake.writes.length = 0;
    const response = await PATCH({ locals, params: { id: "out_1" }, request: jsonRequest("PATCH", "/api/outputs/out_1", { config: { headlineColor: INJECTION, categoryBg: "#000000" } }) } as any);
    expect(response.status).toBe(200);
    const update = fake.writes.find((write) => write.kind === "update" && write.table === fake.schema.contentOutputs)!.data as any;
    expect(update.config.headlineColor).toBeUndefined();
    expect(update.config.categoryBg).toBe("#000000");
  });

  test("PATCH output: a template not enabled in the workspace is refused", async () => {
    const { PATCH } = await import("../apps/web/src/routes/api/outputs/[id]/+server");
    rows = { outputs: [scoped("output", { id: "out_1", contentId: "cnt_1", templateId: null, status: "draft", type: "video", config: {} })], templates: [{ id: "tmpl_x", version: 1, isActive: true, type: "video" }], workspaceTemplates: [] };
    const response = await PATCH({ locals, params: { id: "out_1" }, request: jsonRequest("PATCH", "/api/outputs/out_1", { templateId: "tmpl_x" }) } as any);
    expect(response.status).toBe(400);
  });

  test("POST output: a non-string templateId or a disabled template is refused", async () => {
    const { POST } = await import("../apps/web/src/routes/api/content/[id]/outputs/+server");
    rows = { contents: [{ id: "cnt_1", workspaceId: "ws_1" }], workspaceTemplates: [] };
    const objectId = await POST({ locals, params: { id: "cnt_1" }, request: jsonRequest("POST", "/api/content/cnt_1/outputs", { type: "video", name: "R", templateId: { $ne: 1 } }) } as any);
    expect(objectId.status).toBe(400);
    const disabled = await POST({ locals, params: { id: "cnt_1" }, request: jsonRequest("POST", "/api/content/cnt_1/outputs", { type: "video", name: "R", templateId: "tmpl_news_split_card" }) } as any);
    expect(disabled.status).toBe(400);
  });

  test("PATCH slide: an image from elsewhere is refused", async () => {
    const { PATCH } = await import("../apps/web/src/routes/api/slides/[id]/+server");
    rows = { slides: [scoped("slide", { id: "sld_1", outputId: "out_1" })] };
    const response = await PATCH({ locals, params: { id: "sld_1" }, request: jsonRequest("PATCH", "/api/slides/sld_1", { content: { title: "x", image: "https://evil.example/a.png" } }) } as any);
    expect(response.status).toBe(400);
  });
});

describe("sign-in", () => {
  test("10 tries per 15 minutes per account name and per address", () => {
    for (let i = 0; i < 10; i++) expect(loginThrottled("korban", `10.0.0.${i}`)).toBeNull();
    expect(loginThrottled("korban", "10.0.0.99")).toContain("Terlalu banyak percobaan");
    for (let i = 0; i < 10; i++) expect(loginThrottled(`akun${i}`, "203.0.113.7")).toBeNull();
    expect(loginThrottled("akun-lain", "203.0.113.7")).toContain("Terlalu banyak percobaan");
  });

  test("the login API answers 429 after too many tries and never leaks an error message", async () => {
    const { POST } = await import("../apps/web/src/routes/api/auth/login/+server");
    rows = { users: [] };
    const call = (username: string, ip: string) => POST({ request: jsonRequest("POST", "/api/auth/login", { username, password: "salah" }), cookies: { set() {} }, url: new URL("http://localhost/api/auth/login"), getClientAddress: () => ip } as any);
    for (let i = 0; i < 10; i++) expect((await call("api-korban", "198.51.100.1")).status).toBe(401);
    const blocked = await call("api-korban", "198.51.100.2");
    expect(blocked.status).toBe(429);
    expect((await blocked.json()).error).toContain("Tunggu 15 menit");
    // A failure inside (here: no signing key) is logged, not shown.
    rows = { users: [{ id: "usr_9", username: "benar", email: "b@x", name: "B", role: "editor", sessionVersion: 1, passwordHash: await Bun.password.hash("rahasia-benar", { algorithm: "argon2id" }) }] };
    const saved = process.env.SESSION_SECRET;
    delete process.env.SESSION_SECRET;
    const originalError = console.error;
    console.error = () => {};
    try {
      const response = await POST({ request: jsonRequest("POST", "/api/auth/login", { username: "benar", password: "rahasia-benar" }), cookies: { set() {} }, url: new URL("http://localhost/api/auth/login"), getClientAddress: () => "198.51.100.3" } as any);
      expect(response.status).toBe(500);
      const body = await response.json();
      expect(body.error).toBe("Terjadi kesalahan saat masuk. Coba lagi sebentar lagi.");
      expect(JSON.stringify(body)).not.toContain("SESSION_SECRET");
    } finally {
      process.env.SESSION_SECRET = saved;
      console.error = originalError;
    }
  });

  test("sessions need SESSION_SECRET; no built-in key signs or verifies", () => {
    const saved = process.env.SESSION_SECRET;
    const token = createSessionToken({ id: "u", username: "u", name: "U", email: "u@x", role: "editor", sessionVersion: 1 });
    delete process.env.SESSION_SECRET;
    try {
      expect(() => sessionSecret()).toThrow("SESSION_SECRET");
      expect(() => createSessionToken({ id: "u", username: "u", name: "U", email: "u@x", role: "editor" })).toThrow("SESSION_SECRET");
      expect(verifySessionToken(token)).toBeNull();
    } finally {
      process.env.SESSION_SECRET = saved;
    }
    expect(verifySessionToken(token)?.id).toBe("u");
  });

  test("cookies are Secure when the visitor came over HTTPS", () => {
    const http = new URL("http://localhost/login");
    expect(isHttpsRequest(new Request(http), http)).toBe(false);
    expect(isHttpsRequest(new Request(http, { headers: { "x-forwarded-proto": "https" } }), http)).toBe(true);
    expect(isHttpsRequest(new Request(http, { headers: { "cf-visitor": '{"scheme":"https"}' } }), http)).toBe(true);
    expect(isHttpsRequest(undefined, new URL("https://mokusocial.mokultur.com/"))).toBe(true);
  });
});

describe("client address and AI limits", () => {
  test("behind the local proxy: Cloudflare's address, else the last hop; never the first X-Forwarded-For value", () => {
    const request = (headers: Record<string, string>) => new Request("http://localhost/", { headers });
    expect(clientAddress(request({ "cf-connecting-ip": "203.0.113.5", "x-forwarded-for": "1.1.1.1, 203.0.113.5" }), () => "127.0.0.1")).toBe("203.0.113.5");
    expect(clientAddress(request({ "x-forwarded-for": "6.6.6.6, 198.51.100.20" }), () => "::1")).toBe("198.51.100.20");
    expect(clientAddress(request({ "x-forwarded-for": "6.6.6.6" }), () => "198.51.100.9")).toBe("198.51.100.9");
    expect(clientAddress(request({ "cf-connecting-ip": "not-an-ip" }), () => "127.0.0.1")).toBe("127.0.0.1");
  });

  test("each AI helper allows 40 requests per hour per person", () => {
    for (let i = 0; i < 40; i++) expect(aiAssistLimited("facts", "usr_ai")).toBeNull();
    expect(aiAssistLimited("facts", "usr_ai")).toContain("Terlalu banyak");
    expect(aiAssistLimited("romaji", "usr_ai")).toBeNull();
  });

  test("the AI routes use the limit before any work", async () => {
    const { POST } = await import("../apps/web/src/routes/api/outputs/[id]/quote-translate/+server");
    rows = { outputs: [scoped("output", { id: "out_q", contentId: "cnt_1", templateId: "tmpl_reels_quote", config: { layoutStyle: "reels-quote" } })] };
    const user = { ...locals, user: { id: "usr_quote", role: "editor" } };
    for (let i = 0; i < 40; i++) aiAssistLimited("quote-translate", "usr_quote");
    const response = await POST({ locals: user, params: { id: "out_q" }, request: jsonRequest("POST", "/x", { text: "hai" }) } as any);
    expect(response.status).toBe(429);
  });
});

describe("storage paths", () => {
  test("normalised before the privacy check", () => {
    expect(normalizeStorageKey("social/ws_1/a.png")).toBe("social/ws_1/a.png");
    expect(normalizeStorageKey("./social//ws_1/./a.png")).toBe("social/ws_1/a.png");
    for (const bad of ["uploads/../social/ws_1/a.png", "..", "a/%2e%2e/b", "a\\..\\b", "", "a/\u0000"]) expect(normalizeStorageKey(bad)).toBeNull();
  });

  test("social files cannot be reached through ./ or ..", async () => {
    const { GET } = await import("../apps/web/src/routes/api/storage/[...path]/+server");
    for (const path of ["./social/ws_1/a.png", "uploads/../social/ws_1/a.png", "content//../social/ws_1/a.png"]) {
      let status = 0;
      try { await GET({ params: { path }, request: new Request("http://localhost/api/storage/x"), locals: { user: null } } as any); } catch (error: any) { status = error.status; }
      expect([path, status]).toEqual([path, 404]);
    }
  });
});

describe("server-side fetches of user-chosen URLs", () => {
  test("private, reserved and IPv4-in-IPv6 addresses are refused", () => {
    for (const address of ["0.0.0.0", "10.1.2.3", "100.64.0.1", "100.100.100.200", "127.0.0.1", "169.254.169.254", "172.16.0.1", "172.31.255.255", "192.168.1.8", "192.0.0.1", "198.18.0.1", "224.0.0.1", "255.255.255.255",
      "::", "::1", "::ffff:127.0.0.1", "::ffff:7f00:1", "::ffff:a9fe:a9fe", "::127.0.0.1", "::7f00:1", "0:0:0:0:0:ffff:7f00:0001", "64:ff9b::a00:1", "2002:7f00:1::", "fc00::1", "fd00:ec2::254", "fe80::1%eth0", "ff02::1", "2001:db8::1", "2001::1", "not-an-ip"]) {
      expect([address, isPrivateAddress(address)]).toEqual([address, true]);
    }
    for (const address of ["8.8.8.8", "142.250.4.136", "2606:4700:10::6814:179a", "::ffff:8.8.8.8", "64:ff9b::808:808", "2002:808:808::1"]) expect([address, isPrivateAddress(address)]).toEqual([address, false]);
    expect(parseIPv6("::ffff:192.168.0.1")).toEqual([0, 0, 0, 0, 0, 0xffff, 0xc0a8, 1]);
  });

  test("internal names, schemes and credentials are refused before any request", async () => {
    const publicDns = async () => ["142.250.4.136"];
    for (const url of ["http://localhost/x", "http://metadata.google.internal/", "http://printer.local/", "file:///etc/passwd", "http://user:pass@example.com/", "http://[::ffff:7f00:1]/", "http://2130706433/", "http://0x7f.1/"]) {
      await expect(resolvePublicUrl(url, publicDns)).rejects.toBeInstanceOf(PublicUrlError);
    }
    await expect(resolvePublicUrl("https://rebind.example/feed", async () => ["93.184.215.14", "10.0.0.1"])).rejects.toBeInstanceOf(PublicUrlError);
  });

  test("the request goes to the checked address, and redirects are checked again", async () => {
    const calls: Array<{ url: string; host: string | null; tls: unknown }> = [];
    const fetchImpl = (async (url: string, init: any) => {
      calls.push({ url, host: new Headers(init.headers).get("host"), tls: init.tls });
      return calls.length === 1 ? new Response(null, { status: 302, headers: { location: "http://inside.example/latest" } }) : new Response("ok");
    }) as unknown as typeof fetch;
    const resolveHost = async (host: string) => (host === "feeds.example" ? ["93.184.215.14"] : ["169.254.169.254"]);
    await expect(publicFetch("https://feeds.example/rss", {}, { fetchImpl, resolveHost })).rejects.toBeInstanceOf(PublicUrlError);
    expect(calls).toEqual([{ url: "https://93.184.215.14/rss", host: "feeds.example", tls: { serverName: "feeds.example" } }]);
    const response = await publicFetch("https://feeds.example/rss", {}, { fetchImpl: (async () => new Response("feed")) as unknown as typeof fetch, resolveHost });
    expect(await response.text()).toBe("feed");
  });
});

beforeAll(() => { rows = {}; });
afterAll(() => { rows = {}; });
