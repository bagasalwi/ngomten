import { describe, expect, test } from "bun:test";
import { createHash } from "node:crypto";
import fs from "node:fs";
import path from "node:path";
import { EDITORIAL_FONT_IMPORT } from "../packages/template-engine/src";
import { NUNITO_SANS_FONT_FACES } from "../packages/template-engine/src/fonts/nunito-sans";
import { generateNewsOverlayHtml, newsOverlayOptions, resolveNewsRender } from "../apps/video-renderer/src/news-overlay";
import { GOOGLE_FONTS_DIR } from "../apps/image-renderer/src/asset-route";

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

  test("editorial templates embed Nunito Sans as data URIs, ahead of the other embedded faces", () => {
    expect(EDITORIAL_FONT_IMPORT.startsWith(NUNITO_SANS_FONT_FACES)).toBe(true);
    expect(EDITORIAL_FONT_IMPORT).not.toContain("@import");
    expect(EDITORIAL_FONT_IMPORT).not.toMatch(/url\((?!data:)/);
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

  test("the embedded Nunito Sans is nunito-sans.css with the same files inlined", () => {
    let css = fs.readFileSync(path.join(FONTS, "nunito-sans.css"), "utf8");
    for (const relative of Object.keys(sources.files)) {
      css = css.split(`/fonts/google/${relative}`).join(`data:font/woff2;base64,${fs.readFileSync(path.join(FONTS, relative)).toString("base64")}`);
    }
    expect(NUNITO_SANS_FONT_FACES).toBe(css);
  });
});
