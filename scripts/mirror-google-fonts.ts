/**
 * Re-mirrors the Google Fonts the app and its templates use into apps/web/static/fonts/google/.
 * Nothing fetches from Google at runtime; run this by hand only to update the copies:
 *   bun scripts/mirror-google-fonts.ts
 *
 * For each stylesheet below it requests Google's CSS with a desktop Chrome user agent (the woff2
 * files Chromium gets, every unicode-range subset), stores each woff2 under its gstatic path and
 * writes the CSS with the same @font-face rules, its URLs pointing at /fonts/google/. It also
 * regenerates packages/template-engine/src/fonts/nunito-sans.ts (the editorial Nunito Sans rules,
 * inlined by the editorial templates) and sources.json.
 * Afterwards run scripts/build-app-fonts.py, tests/local_fonts.test.ts and the render parity tests.
 */
import { createHash } from "node:crypto";
import fs from "node:fs/promises";
import path from "node:path";

const ROOT = path.resolve(import.meta.dir, "..");
const OUT = path.join(ROOT, "apps/web/static/fonts/google");
const EMBED = path.join(ROOT, "packages/template-engine/src/fonts/nunito-sans.ts");
const CSS_API = "https://fonts.googleapis.com/css2";
const FILE_HOST = "https://fonts.gstatic.com/";
const PUBLIC_PATH = "/fonts/google/";
const USER_AGENT = "Mozilla/5.0 (X11; Linux x86_64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/149.0.0.0 Safari/537.36";

/** Each stylesheet the code used to link, by the query it used. */
export const STYLESHEETS = {
  /** apps/web/src/app.html: the app UI. */
  "app.css": "family=Inter:wght@400;500;600;700;800;900&family=JetBrains+Mono:wght@400;500;600&display=swap",
  /** CanvaEditor: Classic White badges in the preview. */
  "nunito-sans-700.css": "family=Nunito+Sans:wght@700&display=swap",
  /** apps/video-renderer/src/news-overlay.ts: Classic White and the news video overlays. */
  "news-overlay.css": "family=Inter:wght@400;500;600;700;800;900&family=Nunito+Sans:wght@400;500;600;700;800;900&family=JetBrains+Mono:wght@500;700&display=swap",
  /** packages/template-engine/src/editorial-style.ts (embedded, see nunito-sans.ts). */
  "nunito-sans.css": "family=Nunito+Sans:wght@400;500;600;700;800;900&display=swap",
  /** The app's serif. Pages do not link it: scripts/build-app-fonts.py cuts static/fonts/app/ from its files. */
  "landing.css": "family=Newsreader:ital,opsz,wght@0,6..72,400;0,6..72,500;1,6..72,500;1,6..72,600&display=swap",
} as const;

const LICENSES: Record<string, string> = {
  "Inter-OFL.txt": "https://raw.githubusercontent.com/google/fonts/main/ofl/inter/OFL.txt",
  "JetBrainsMono-OFL.txt": "https://raw.githubusercontent.com/google/fonts/main/ofl/jetbrainsmono/OFL.txt",
  "NunitoSans-OFL.txt": "https://raw.githubusercontent.com/google/fonts/main/ofl/nunitosans/OFL.txt",
  "Newsreader-OFL.txt": "https://raw.githubusercontent.com/google/fonts/main/ofl/newsreader/OFL.txt",
};

const sha256 = (data: Uint8Array | string) => createHash("sha256").update(data).digest("hex");

async function get(url: string): Promise<Response> {
  const response = await fetch(url, { headers: { "User-Agent": USER_AGENT } });
  if (!response.ok) throw new Error(`${url}: HTTP ${response.status}`);
  return response;
}

async function main() {
  await fs.mkdir(OUT, { recursive: true });
  const files = new Map<string, string>();
  const sources: Record<string, unknown> = {};
  const stylesheets: Record<string, string> = {};
  for (const [name, query] of Object.entries(STYLESHEETS)) {
    const url = `${CSS_API}?${query}`;
    const css = await (await get(url)).text();
    const urls = [...css.matchAll(/url\((https:\/\/fonts\.gstatic\.com\/[^)]+)\)/g)].map((m) => m[1]);
    if (!urls.length || urls.some((u) => !u.endsWith(".woff2")) || !css.includes("unicode-range")) throw new Error(`${name}: unexpected CSS (not woff2 subsets)`);
    for (const fileUrl of new Set(urls)) {
      const relative = fileUrl.slice(FILE_HOST.length);
      if (!/^s\/[a-z0-9]+\/v\d+\/[A-Za-z0-9_-]+\.woff2$/.test(relative)) throw new Error(`unexpected file path ${relative}`);
      if (!files.has(relative)) {
        const bytes = new Uint8Array(await (await get(fileUrl)).arrayBuffer());
        await fs.mkdir(path.dirname(path.join(OUT, relative)), { recursive: true });
        await fs.writeFile(path.join(OUT, relative), bytes);
        files.set(relative, sha256(bytes));
      }
    }
    const local = css.split(FILE_HOST).join(PUBLIC_PATH);
    await fs.writeFile(path.join(OUT, name), local);
    stylesheets[name] = local;
    sources[name] = { query, faces: (css.match(/@font-face/g) || []).length, files: [...new Set(urls)].map((u) => u.slice(FILE_HOST.length)) };
  }

  // Drop files an older mirror left behind.
  for (const entry of await fs.readdir(path.join(OUT, "s"), { recursive: true, withFileTypes: true })) {
    const full = path.join(entry.parentPath, entry.name);
    const relative = path.relative(OUT, full);
    if (entry.isFile() && !files.has(relative)) await fs.rm(full);
  }

  for (const [name, url] of Object.entries(LICENSES)) await fs.writeFile(path.join(OUT, name), await (await get(url)).text());

  await fs.writeFile(path.join(OUT, "sources.json"), JSON.stringify({
    note: "Mirrored by scripts/mirror-google-fonts.ts from Google Fonts' css2 API (query per stylesheet). Same @font-face rules as Google's CSS; URLs point at /fonts/google/.",
    userAgent: USER_AGENT,
    mirroredAt: new Date().toISOString().slice(0, 10),
    stylesheets: sources,
    files: Object.fromEntries([...files].sort()),
  }, null, 2) + "\n");

  // Editorial templates carry the rules inline and load the files from /fonts-cors/google/ (with CORS,
  // for sandboxed previews); see editorialFontCss in packages/template-engine/src/editorial-style.ts.
  await fs.writeFile(EMBED, [
    "// Nunito Sans, SIL Open Font License (see apps/web/static/fonts/google/NunitoSans-OFL.txt).",
    "// Generated by scripts/mirror-google-fonts.ts: apps/web/static/fonts/google/nunito-sans.css, Google's",
    "// @font-face rules for Nunito Sans 400-900. Editorial documents load the files by URL from FONTS_CORS_PATH.",
    `const RULES = ${JSON.stringify(stylesheets["nunito-sans.css"])};`,
    "",
    "/** The app route that serves /fonts/google/* with CORS and long caching (sandboxed previews have an opaque origin). */",
    'export const FONTS_CORS_PATH = "/fonts-cors/google/";',
    "",
    "/** The rules with their files on `fontOrigin` (empty: the page's own origin; the renderers pass RENDER_ASSET_ORIGIN). */",
    "export function nunitoSansFontFaces(fontOrigin = \"\"): string {",
    `  return RULES.split(${JSON.stringify(PUBLIC_PATH)}).join(fontOrigin + FONTS_CORS_PATH);`,
    "}",
    "",
  ].join("\n"));

  console.log(`mirrored ${Object.keys(STYLESHEETS).length} stylesheets, ${files.size} woff2 files into ${path.relative(ROOT, OUT)}`);
}

if (import.meta.main) await main();
