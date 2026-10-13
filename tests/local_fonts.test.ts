import { describe, expect, test } from "bun:test";
import { createHash } from "node:crypto";
import fs from "node:fs";
import path from "node:path";
import { editorialFontCss, renderImageSlideHtml } from "../packages/template-engine/src";
import { FONTS_CORS_PATH, nunitoSansFontFaces } from "../packages/template-engine/src/fonts/nunito-sans";
import { GET as corsFont } from "../apps/web/src/routes/fonts-cors/google/[...path]/+server";
import { generateNewsOverlayHtml, newsOverlayOptions, resolveNewsRender } from "../apps/video-renderer/src/news-overlay";
import { GOOGLE_FONTS_DIR, RENDER_ASSET_ORIGIN } from "../apps/image-renderer/src/asset-route";

/**
 * Mokusocial loads no font from Google: the files are mirrored in apps/web/static/fonts/google
 * (scripts/mirror-google-fonts.ts) and every context loads that copy.
 */
const ROOT = path.resolve(import.meta.dir, "..");
const GOOGLE = /fonts\.(googleapis|gstatic)\.com/;
const FONTS = path.join(ROOT, "apps/web/static/fonts/google");
const sources = JSON.parse(fs.readFileSync(path.join(FONTS, "sources.json"), "utf8"));
const sha256 = (data: Uint8Array) => createHash("sha256").update(data).digest("hex");

describe("no Google Fonts at runtime", () => {
  test("no source file outside tests and docs references fonts.googleapis.com or fonts.gstatic.com", () => {
    const listed = Bun.spawnSync(["git", "ls-files", "--cached", "--others", "--exclude-standard", "--", "apps", "packages", "scripts", "deploy"], { cwd: ROOT });
    expect(listed.exitCode).toBe(0);
    const files = listed.stdout.toString().split("\n").filter(Boolean)
      // Documentation, and the maintainer script that re-mirrors the files (never run by the app).
      .filter((file) => !file.endsWith(".md") && file !== "scripts/mirror-google-fonts.ts")
      .filter((file) => fs.existsSync(path.join(ROOT, file)));
    expect(files.length).toBeGreaterThan(200);
    const offenders = files.filter((file) => GOOGLE.test(fs.readFileSync(path.join(ROOT, file), "latin1")));
    expect(offenders).toEqual([]);
  });

  test("app.html and the Classic White editor link the mirrored stylesheets", () => {
    const app = fs.readFileSync(path.join(ROOT, "apps/web/src/app.html"), "utf8");
    expect(app).toContain('<link href="/fonts/google/app.css" rel="stylesheet">');
    expect(app).not.toContain("preconnect");
    const editor = fs.readFileSync(path.join(ROOT, "apps/web/src/lib/components/CanvaEditor.svelte"), "utf8");
    expect(editor).toContain('href="/fonts/google/nunito-sans-700.css"');
  });

  test("news overlays link the mirrored stylesheet, from the render origin on the server", () => {
    const options = newsOverlayOptions(resolveNewsRender({ layoutStyle: "mokultur-white", headline: "Judul" }, "Output", "tmpl_mokultur_white_reels"));
    expect(generateNewsOverlayHtml(options)).toContain('<link href="/fonts/google/news-overlay.css" rel="stylesheet">');
    expect(generateNewsOverlayHtml({ ...options, fontOrigin: "http://mokusocial-render.invalid" })).toContain('<link href="http://mokusocial-render.invalid/fonts/google/news-overlay.css" rel="stylesheet">');
  });

  test("editorial pages carry Google's Nunito Sans rules with the files on the CORS route", () => {
    const css = editorialFontCss();
    expect(css.startsWith(nunitoSansFontFaces())).toBe(true);
    expect(css).not.toContain("@import");
    const urls = [...css.matchAll(/url\((?!data:)([^)]+)\)/g)].map((m) => m[1]);
    expect(urls.length).toBe(30);
    for (const url of urls) expect(url.startsWith(FONTS_CORS_PATH + "s/nunitosans/")).toBe(true);
    // The server renderers pass the render origin, which routeRenderAssets answers from disk.
    const server = renderImageSlideHtml({ design: "news-poster", content: { title: "Judul" }, images: {}, style: {}, fontOrigin: RENDER_ASSET_ORIGIN });
    expect(server).toContain(`url(${RENDER_ASSET_ORIGIN}${FONTS_CORS_PATH}s/nunitosans/`);
    expect(server).not.toMatch(/url\(\/fonts-cors\//);
  });

  test("the CORS font route serves versioned files with CORS and a year of caching, and nothing else", async () => {
    const fetch = async (url: string) => {
      const file = Bun.file(path.join(ROOT, "apps/web/static", url));
      return (await file.exists()) ? new Response(file) : new Response("", { status: 404 });
    };
    const file = Object.keys(sources.files).find((f) => f.startsWith("s/nunitosans/"))!;
    const response = await corsFont({ params: { path: file }, fetch } as any);
    expect(response.headers.get("access-control-allow-origin")).toBe("*");
    expect(response.headers.get("cache-control")).toBe("public, max-age=31536000, immutable");
    expect(response.headers.get("content-type")).toBe("font/woff2");
    expect(sha256(new Uint8Array(await response.arrayBuffer()))).toBe(sources.files[file]);
    for (const bad of ["app.css", "../app.html", "s/inter/v20/x.woff2"]) {
      await expect(corsFont({ params: { path: bad }, fetch } as any)).rejects.toMatchObject({ status: 404 });
    }
    // Sandboxed previews request fonts without cookies: the route must not need a session.
    expect(fs.readFileSync(path.join(ROOT, "apps/web/src/hooks.server.ts"), "utf8")).toContain('pathname.startsWith("/fonts-cors/")');
  });
});

describe("mirrored files", () => {
  test("every stylesheet points at files that exist, with Google's rules", () => {
    expect(GOOGLE_FONTS_DIR).toBe(FONTS);
    for (const [name, info] of Object.entries<any>(sources.stylesheets)) {
      const css = fs.readFileSync(path.join(FONTS, name), "utf8");
      expect((css.match(/@font-face/g) || []).length).toBe(info.faces);
      const urls = [...css.matchAll(/url\(([^)]+)\)/g)].map((m) => m[1]);
      expect(urls.length).toBe(info.faces);
      for (const url of urls) {
        expect(url.startsWith("/fonts/google/s/")).toBe(true);
        const relative = url.slice("/fonts/google/".length);
        expect(sha256(fs.readFileSync(path.join(FONTS, relative)))).toBe(sources.files[relative]);
      }
      expect(css).toContain("font-display: swap;");
      expect(css).toContain("unicode-range:");
    }
    for (const license of ["Inter-OFL.txt", "JetBrainsMono-OFL.txt", "NunitoSans-OFL.txt"]) {
      expect(fs.readFileSync(path.join(FONTS, license), "utf8")).toContain("SIL OPEN FONT LICENSE");
    }
  });

  test("the editorial Nunito Sans rules are nunito-sans.css", () => {
    const css = fs.readFileSync(path.join(FONTS, "nunito-sans.css"), "utf8");
    expect(nunitoSansFontFaces("")).toBe(css.split("/fonts/google/").join(FONTS_CORS_PATH));
  });
});
