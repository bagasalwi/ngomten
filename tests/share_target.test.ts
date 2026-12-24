import { describe, expect, test } from "bun:test";
import { readFileSync } from "node:fs";
import { join } from "node:path";
import { DISABLED_VIDEO_PLATFORM_MESSAGE } from "../packages/shared/src/video-links";
import { useFakeDb } from "./helpers/fake-db";
import { workspaceLocals } from "./helpers/workspace-locals";

/** Installable app + share target: the manifest, the link in what was shared, and /share. */

process.env.SESSION_SECRET ||= "test-session-secret-share";

const REELS_CARD = "tmpl_reels_card";
/** templateUsageCounts rows: outputs per template in the last 60 days. */
let usage: Array<{ templateId: string; uses: number }> = [];
const template = (id: string, name: string, type: string) => ({ id, name, slug: id, type, version: 1, renderer: "html", defaultConfig: {}, schema: {}, isActive: true });
const fake = useFakeDb((table) => {
  if (table === fake.schema.templates) return [template("tmpl_classic_white_reels", "Classic White (Reels)", "video"), template(REELS_CARD, "Reels Card", "video"), template("tmpl_classic_white_images", "Classic White", "carousel")];
  if (table === fake.schema.workspaceTemplates) return ["tmpl_classic_white_reels", REELS_CARD, "tmpl_classic_white_images"].map((templateId, sort) => ({ workspaceId: "ws_mokultur", templateId, isEnabled: true, displayName: null, defaultConfig: {}, sort }));
  if (table === fake.schema.contentOutputs) return usage;
  return [];
});

const { firstLink } = await import("../apps/web/src/lib/share-link");
const { classifySharedLink, usualTemplate, outputsForChoice, parseOutputChoice } = await import("../apps/web/src/lib/server/share");
const share = await import("../apps/web/src/routes/share/+page.server");

const web = (path: string) => new URL(`../apps/web/${path}`, import.meta.url);

describe("the link in what was shared", () => {
  test("url first, then text, then title; the X app's ?s= share text", () => {
    expect(firstLink("", "https://x.com/DiscussingFilm/status/1850000000000000000?s=46&t=abc", "")).toBe("https://x.com/DiscussingFilm/status/1850000000000000000?s=46&t=abc");
    expect(firstLink("https://www.tiktok.com/@a/video/1", "lihat https://x.com/a/status/2", null)).toBe("https://www.tiktok.com/@a/video/1");
    expect(firstLink(null, "Trailer baru! https://vt.tiktok.com/ZSabc123/ keren", "Judul")).toBe("https://vt.tiktok.com/ZSabc123/");
    expect(firstLink(null, null, "Artikel https://variety.com/2026/film/zod/")).toBe("https://variety.com/2026/film/zod/");
  });

  test("sentence punctuation is not part of the link; a closing bracket that belongs to it is", () => {
    expect(firstLink("", "Baca ini: https://example.com/berita/zod.", "")).toBe("https://example.com/berita/zod");
    expect(firstLink("", "(sumber: https://x.com/a/status/3)", "")).toBe("https://x.com/a/status/3");
    expect(firstLink("", "“https://example.com/a”, katanya!", "")).toBe("https://example.com/a");
    expect(firstLink("", "https://en.wikipedia.org/wiki/Zod_(character)", "")).toBe("https://en.wikipedia.org/wiki/Zod_(character)");
  });

  test("a bare x.com / tiktok.com address gets https://; nothing else is invented", () => {
    expect(firstLink("", "x.com/a/status/4", "")).toBe("https://x.com/a/status/4");
    expect(firstLink("", "cek www.tiktok.com/@a/video/5", "")).toBe("https://www.tiktok.com/@a/video/5");
    expect(firstLink("", "Tidak ada link di sini", "Judul saja")).toBeNull();
    expect(firstLink("", "javascript:alert(1) ftp://example.com/x", "")).toBeNull();
    expect(firstLink(undefined, undefined, undefined)).toBeNull();
  });
});

describe("what kind of link", () => {
  test("posts and videos, articles, and links that cannot be used", () => {
    expect(classifySharedLink("https://x.com/a/status/1850000000000000000?s=46")).toEqual({ url: "https://x.com/a/status/1850000000000000000", kind: "x", label: "Post X" });
    expect(classifySharedLink("https://vt.tiktok.com/ZSabc123/")).toMatchObject({ kind: "tiktok", label: "Video TikTok" });
    expect(classifySharedLink("https://www.facebook.com/share/r/1AbCdEf/")).toMatchObject({ kind: "facebook" });
    expect(classifySharedLink("https://youtu.be/dQw4w9WgXcQ")).toMatchObject({ kind: "youtube", label: "Video YouTube" });
    expect(classifySharedLink("https://variety.com/2026/film/news/zod-1236/")).toMatchObject({ kind: "article", label: expect.stringMatching(/^Artikel · /) });
    expect(classifySharedLink("https://www.instagram.com/p/ABC/")).toMatchObject({ kind: "unsupported", problem: expect.stringContaining("belum bisa dipakai") });
    expect(classifySharedLink("https://x.com/DiscussingFilm")).toMatchObject({ kind: "unsupported" });
  });

  test("YouTube says why it cannot be used only where the server turns it off", () => {
    // DISABLED_VIDEO_PLATFORMS is read once, when the server starts: each case is a start of its own.
    const asked = (off: string) => JSON.parse(Bun.spawnSync([process.execPath, "-e", `import { classifySharedLink } from "./apps/web/src/lib/server/share"; console.log(JSON.stringify(classifySharedLink("https://youtu.be/dQw4w9WgXcQ")));`],
      { cwd: join(import.meta.dir, ".."), env: { ...process.env, DISABLED_VIDEO_PLATFORMS: off } }).stdout.toString());
    expect(asked("")).toEqual({ url: "https://www.youtube.com/watch?v=dQw4w9WgXcQ", kind: "youtube", label: "Video YouTube" });
    expect(asked("tiktok").problem).toBeUndefined();
    expect(asked("youtube")).toMatchObject({ kind: "youtube", problem: DISABLED_VIDEO_PLATFORM_MESSAGE });
  });

  test("the usual reel template: the most used ('Sering dipakai') video template still offered", () => {
    expect(usualTemplate({ a: 2, b: 5, c: 9 }, ["a", "b"])).toBe("b");
    expect(usualTemplate({ a: 1 }, ["a"])).toBeUndefined(); // used once is not "usual" yet
    expect(usualTemplate({}, ["a"])).toBeUndefined();
  });

  test("a post keeps the plain default path (no plan); another template or an article sends one", () => {
    const templates = [{ id: "tmpl_classic_white_reels", isActive: true }, { id: REELS_CARD, isActive: true }, { id: "tmpl_classic_white_images", isActive: true }];
    const post = classifySharedLink("https://x.com/a/status/1");
    expect(outputsForChoice(post, { format: "video", templateId: "tmpl_classic_white_reels" }, templates)).toBeUndefined();
    expect(outputsForChoice(post, { format: "video", templateId: REELS_CARD }, templates)).toEqual([{ format: "video", templateId: REELS_CARD }]);
    const article = classifySharedLink("https://variety.com/2026/zod/");
    expect(outputsForChoice(article, { format: "carousel", templateId: "tmpl_classic_white_images" }, templates)).toEqual([{ format: "carousel", templateId: "tmpl_classic_white_images" }]);
    expect(parseOutputChoice("carousel:layer:abc_1")).toEqual({ format: "carousel", templateId: "layer:abc_1" });
    expect(parseOutputChoice("poster:x")).toBeNull();
  });
});

describe("manifest and app shell", () => {
  const manifest = JSON.parse(readFileSync(web("static/manifest.webmanifest"), "utf8"));

  test("installable: name, standalone, start at the dashboard, neutral colours", () => {
    expect(manifest).toMatchObject({ name: "Ngomten", short_name: "Ngomten", start_url: "/dashboard", scope: "/", display: "standalone", background_color: "#fffbf3", theme_color: "#fffbf3" });
  });

  test("share target: GET /share with title, text and url", () => {
    expect(manifest.share_target).toEqual({ action: "/share", method: "GET", params: { title: "title", text: "text", url: "url" } });
  });

  test("icons exist, are PNGs of the stated size, small, with maskable ones", () => {
    const size = (path: string) => { const png = readFileSync(web(`static${path}`)); expect(png.subarray(1, 4).toString()).toBe("PNG"); return `${png.readUInt32BE(16)}x${png.readUInt32BE(20)}`; };
    for (const icon of manifest.icons) {
      expect(size(icon.src)).toBe(icon.sizes);
      expect(readFileSync(web(`static${icon.src}`)).length).toBeLessThan(20_000);
    }
    expect(manifest.icons.filter((icon: any) => icon.purpose === "maskable").map((icon: any) => icon.sizes).sort()).toEqual(["192x192", "512x512"]);
    expect(size("/icons/apple-touch-icon.png")).toBe("180x180");
    expect(size("/icons/badge-96.png")).toBe("96x96");
    expect(size("/favicon.png")).toBe("64x64");
  });

  test("app.html links the manifest, the iPhone icon and theme-color; the service worker caches nothing", () => {
    const html = readFileSync(web("src/app.html"), "utf8");
    expect(html).toContain('<link rel="manifest" href="/manifest.webmanifest" />');
    expect(html).toContain('<link rel="apple-touch-icon" href="/icons/apple-touch-icon.png" />');
    expect(html).toContain('<meta name="theme-color"');
    const worker = readFileSync(web("src/service-worker.ts"), "utf8");
    expect(worker).not.toMatch(/addEventListener\(\s*["']fetch["']/);
    expect(worker).not.toMatch(/caches\.open|cache\.put|cache\.addAll/);
    for (const event of ["push", "notificationclick", "pushsubscriptionchange"]) expect(worker).toContain(`addEventListener("${event}"`);
    expect(readFileSync(web("svelte.config.js"), "utf8")).toContain("serviceWorker: { register: false }");
  });
});

describe("/share", () => {
  const locals = () => workspaceLocals({ id: "usr_editor", username: "editor", name: "Editor", email: "e@example.invalid", role: "editor" }, "creator");
  const load = (query: string) => share.load({ url: new URL(`http://localhost/share${query}`), locals: locals() } as any) as Promise<any>;

  test("signed out, it goes to the login and back to the same share", async () => {
    const { handle } = await import("../apps/web/src/hooks.server");
    const event: any = { url: new URL("http://localhost/share?text=https%3A%2F%2Fx.com%2Fa%2Fstatus%2F1"), cookies: { get: () => undefined, set() {}, delete() {} }, locals: {} };
    const result = await Promise.resolve(handle({ event, resolve: async () => new Response("ok") })).catch((error) => error);
    expect(result.status).toBe(303);
    expect(result.location).toBe(`/login?redirect=${encodeURIComponent("/share?text=https%3A%2F%2Fx.com%2Fa%2Fstatus%2F1")}`);
  });

  test("no link: a friendly page, no templates loaded", async () => {
    expect(await load("?title=Halo&text=Tanpa%20link")).toEqual({ link: null, groups: [], selected: "", workspaceName: "Mokultur" });
  });

  test("a link that cannot be used says why, and offers no template", async () => {
    const data = await load("?text=https%3A%2F%2Fwww.instagram.com%2Fp%2FABC%2F");
    expect(data.link.problem).toContain("belum bisa dipakai");
    expect(data.groups).toEqual([]);
  });

  test("an X post starts with the workspace's usual reel template", async () => {
    usage = [{ templateId: REELS_CARD, uses: 7 }, { templateId: "tmpl_classic_white_reels", uses: 2 }];
    const data = await load("?text=lihat%20https%3A%2F%2Fx.com%2Fa%2Fstatus%2F1850000000000000000%3Fs%3D46");
    expect(data.link).toEqual({ url: "https://x.com/a/status/1850000000000000000", kind: "x", label: "Post X" });
    expect(data.selected).toBe(`video:${REELS_CARD}`);
    expect(data.groups.map((group: any) => group.format)).toEqual(["video", "carousel", "single"]);
    // Sering dipakai first, as in every template picker.
    expect(data.groups[0].templates.map((template: any) => template.id)).toEqual([REELS_CARD, "tmpl_classic_white_reels"]);
    usage = [];
    expect((await load("?url=https%3A%2F%2Fx.com%2Fa%2Fstatus%2F1")).selected).toBe("video:tmpl_classic_white_reels");
  });

  test("an article starts as a carousel, never a reel", async () => {
    const data = await load("?url=https%3A%2F%2Fvariety.com%2F2026%2Ffilm%2Fzod%2F");
    expect(data.selected).toBe("carousel:tmpl_classic_white_images");
    expect(data.groups.map((group: any) => group.format)).not.toContain("video");
  });

  function action(fields: Record<string, string>, reply: { status: number; body: any }) {
    const calls: Array<{ url: string; body: any }> = [];
    const fetch = async (url: string, init: RequestInit) => { calls.push({ url, body: JSON.parse(String(init.body)) }); return new Response(JSON.stringify(reply.body), { status: reply.status }); };
    const form = new FormData();
    for (const [key, value] of Object.entries(fields)) form.set(key, value);
    const run = Promise.resolve().then(() => share.actions.default({ request: new Request("http://localhost/share", { method: "POST", body: form }), locals: locals(), fetch } as any)).catch((thrown) => thrown);
    return { calls, run };
  }

  test("Mulai: the same POST /api/content as Buat konten → Link, then the new content's editor", async () => {
    const plain = action({ link: "https://x.com/a/status/1?s=46", context: " Zod kembali ", output: "video:tmpl_classic_white_reels" }, { status: 201, body: { content: { id: "cnt_9" }, created: true, outputs: [] } });
    const redirected: any = await plain.run;
    expect([redirected.status, redirected.location]).toEqual([303, "/content/cnt_9"]);
    expect(plain.calls).toEqual([{ url: "/api/content", body: { sourceType: "url", sourceUrl: "https://x.com/a/status/1", context: "Zod kembali" } }]);

    const chosen = action({ link: "https://x.com/a/status/1", output: `video:${REELS_CARD}` }, { status: 201, body: { content: { id: "cnt_10" }, created: true, outputs: [{ id: "out_3", type: "video" }] } });
    expect((await chosen.run).location).toBe("/content/cnt_10?output=out_3");
    expect(chosen.calls[0].body.outputs).toEqual([{ format: "video", templateId: REELS_CARD }]);

    const existing = action({ link: "https://x.com/a/status/1", output: "video:tmpl_classic_white_reels" }, { status: 200, body: { content: { id: "cnt_old" }, created: false, outputs: [] } });
    expect((await existing.run).location).toBe("/content/cnt_old?existing=1");
  });

  test("a refused link or an API error stays on the page with the reason", async () => {
    const refused = action({ link: "https://www.instagram.com/p/ABC/", output: "" }, { status: 201, body: {} });
    expect(await refused.run).toMatchObject({ status: 400, data: { message: expect.stringContaining("belum bisa dipakai") } });
    expect(refused.calls).toEqual([]);
    const failed = action({ link: "https://x.com/a/status/1", context: "x", output: "video:tmpl_classic_white_reels" }, { status: 400, body: { message: "Template yang dipilih sedang tidak aktif." } });
    expect(await failed.run).toMatchObject({ status: 400, data: { message: "Template yang dipilih sedang tidak aktif.", context: "x" } });
  });
});
