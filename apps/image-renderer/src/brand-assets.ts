/**
 * The output's workspace brand for the server renderers: loaded from workspaces.brand and turned
 * into data URIs, so captured documents need no network. Bundled files (`/logos/...`, `/fonts/...`)
 * come from apps/web/static, uploads (`/api/storage/branding/...`) from storage. A brand file that
 * no longer exists is left out (with a warning) rather than failing the render.
 */
import fs from "node:fs/promises";
import path from "node:path";
import type { StorageProvider } from "@ngomten/storage";
import { getWorkspaceBrandRow } from "@ngomten/database";
import { BRAND_FONT_URL, brandAssets, normalizeBrand, validBrandAssetUrl, type BrandAssets, type BrandRenderAssets, type WorkspaceBrand } from "@ngomten/template-engine";

const STATIC_ROOT = path.resolve(import.meta.dir, "../../web/static");

export function brandFileMime(file: string): string {
  const ext = path.extname(file).toLowerCase();
  return ext === ".svg" ? "image/svg+xml" : ext === ".webp" ? "image/webp" : ext === ".jpg" || ext === ".jpeg" ? "image/jpeg" : ext === ".woff2" ? "font/woff2" : "image/png";
}

/** A brand file (or the bundled font) as a data URI; "" when it is empty, not allowed or missing. */
export async function brandFileDataUri(url: string, storage: StorageProvider): Promise<string> {
  if (!url) return "";
  if (url.startsWith("data:")) return url;
  try {
    if (url === BRAND_FONT_URL || (url.startsWith("/logos/") && validBrandAssetUrl(url))) {
      const file = path.join(STATIC_ROOT, url.slice(1));
      if (!file.startsWith(STATIC_ROOT + path.sep)) return "";
      return `data:${brandFileMime(file)};base64,${(await fs.readFile(file)).toString("base64")}`;
    }
    if (url.startsWith("/api/storage/") && validBrandAssetUrl(url)) {
      const key = url.replace(/^\/api\/storage\//, "");
      if (!(await storage.exists(key))) {
        console.warn(`[brand] ${url} not found in storage; rendering without it.`);
        return "";
      }
      return `data:${brandFileMime(key)};base64,${(await storage.get(key)).toString("base64")}`;
    }
  } catch (error: any) {
    console.warn(`[brand] Could not read ${url}:`, error?.message || error);
  }
  return "";
}

export async function loadWorkspaceBrand(workspaceId: string | null | undefined): Promise<WorkspaceBrand> {
  const row = await getWorkspaceBrandRow(workspaceId);
  return normalizeBrand(row?.brand, row?.name);
}

/**
 * The brand's logos and social footer as data URIs. The dark-background logos, the
 * mascot and the Arcade logo are embedded in the returned `brand` itself (the designs read them there); one that cannot be read is left empty,
 * so that design draws the normal logo instead of a broken image. Pass `assets.brand` on.
 */
export async function resolveBrandAssets(brand: WorkspaceBrand, storage: StorageProvider): Promise<BrandAssets> {
  const [primaryLogo, secondaryLogo, socialFooter, primaryLogoDarkUrl, secondaryLogoDarkUrl, mascotUrl, arcadeLogoUrl] = await Promise.all([
    brandFileDataUri(brand.primaryLogoUrl, storage),
    brandFileDataUri(brand.secondaryLogoUrl, storage),
    brandFileDataUri(brand.socialFooterUrl, storage),
    brandFileDataUri(brand.primaryLogoDarkUrl, storage),
    brandFileDataUri(brand.secondaryLogoDarkUrl, storage),
    brandFileDataUri(brand.mascotUrl, storage),
    brandFileDataUri(brand.arcadeLogoUrl, storage),
  ]);
  return { ...brandAssets({ ...brand, primaryLogoDarkUrl, secondaryLogoDarkUrl, mascotUrl, arcadeLogoUrl }), primaryLogo, secondaryLogo, socialFooter };
}

/** Brand assets plus the embedded Inter font, for the Reels Card, Music and Highlight captures. */
export async function resolveBrandRenderAssets(brand: WorkspaceBrand, storage: StorageProvider): Promise<BrandRenderAssets> {
  const [assets, font] = await Promise.all([resolveBrandAssets(brand, storage), brandFileDataUri(BRAND_FONT_URL, storage)]);
  return { ...assets, font };
}
