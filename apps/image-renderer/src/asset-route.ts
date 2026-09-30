import type { BrowserContext, Page } from "playwright";
import { LocalStorageProvider, type StorageProvider } from "@mokusocial/storage";

/** Origin palsu; request ke sini dilayani langsung dari storage oleh Playwright. */
export const RENDER_ASSET_ORIGIN = "http://mokusocial-render.invalid";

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
