import fs from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";
import type { BrowserContext, Page } from "playwright";
import { LocalStorageProvider, type StorageProvider } from "@mokusocial/storage";
import { CUSTOM_FONT_TYPES, customFontKeyOfPath } from "../../../packages/template-engine/src/custom-fonts";

/** Origin palsu; request ke sini dilayani langsung dari storage oleh Playwright. */
export const RENDER_ASSET_ORIGIN = "http://mokusocial-render.invalid";

/** The self-hosted Google font files (scripts/mirror-google-fonts.ts), as the app serves them at /fonts/google/. */
export const GOOGLE_FONTS_DIR = fileURLToPath(new URL("../../web/static/fonts/google", import.meta.url));
const FONT_PATH = /^\/fonts(?:-cors)?\/google\/((?:s\/[a-z0-9]+\/v\d+\/[A-Za-z0-9_-]+\.woff2)|[a-z0-9-]+\.css)$/;

export function renderAssetUrl(storageKey: string): string {
  return `${RENDER_ASSET_ORIGIN}/${storageKey.split("/").map(encodeURIComponent).join("/")}`;
}

/**
 * Layani gambar renderer lewat route, bukan data URI base64.
 * HTML jadi kecil, dan untuk local storage Playwright membaca file langsung dari disk.
 */
export async function routeRenderAssets(context: BrowserContext | Page, storage: StorageProvider): Promise<void> {
  await context.route(`${RENDER_ASSET_ORIGIN}/**`, async (route) => {
    const url = new URL(route.request().url());
    // Overlays link /fonts/google/... and editorial pages load /fonts-cors/google/... on this origin
    // (fontOrigin in news-overlay.ts and editorialFontCss): served from disk,
    // with CORS because the about:blank page loads them cross-origin.
    const font = FONT_PATH.exec(url.pathname);
    if (font) {
      const file = path.join(GOOGLE_FONTS_DIR, font[1]);
      await route.fulfill(fs.existsSync(file) ? { path: file, headers: { "Access-Control-Allow-Origin": "*" } } : { status: 404, body: "" });
      return;
    }
    // Font sendiri (0048): a workspace's uploaded face, from storage, with CORS like the other fonts.
    const customFontKey = customFontKeyOfPath(url.pathname);
    if (customFontKey) {
      if (!(await storage.exists(customFontKey))) { await route.fulfill({ status: 404, body: "", headers: { "Access-Control-Allow-Origin": "*" } }); return; }
      const headers = { "Access-Control-Allow-Origin": "*", "Content-Type": CUSTOM_FONT_TYPES[customFontKey.split(".").pop() as keyof typeof CUSTOM_FONT_TYPES] };
      if (storage instanceof LocalStorageProvider) await route.fulfill({ path: storage.getAbsoluteFilePath(customFontKey), headers });
      else await route.fulfill({ body: await storage.get(customFontKey), headers });
      return;
    }
    const storageKey = url.pathname.slice(1).split("/").map(decodeURIComponent).join("/");
    // Tolak traversal; key storage tidak pernah berisi "..".
    if (!storageKey || storageKey.split("/").includes("..") || !(await storage.exists(storageKey))) {
      await route.fulfill({ status: 404, body: "" });
      return;
    }
    if (storage instanceof LocalStorageProvider) {
      await route.fulfill({ path: storage.getAbsoluteFilePath(storageKey) });
      return;
    }
    await route.fulfill({ body: await storage.get(storageKey) });
  });
}
