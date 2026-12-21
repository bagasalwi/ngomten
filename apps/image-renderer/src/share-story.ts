import type { Browser } from "playwright";
import { getStorageProvider } from "@ngomten/storage";
import { renderShareStoryHtml, shareStoryLayout, type StorySticker } from "@ngomten/template-engine";
import { acquireRenderBrowser } from "./browser";

export { shareStoryHint } from "@ngomten/template-engine";
import { RENDER_ASSET_ORIGIN, renderAssetUrl, routeRenderAssets } from "./asset-route";
import { loadWorkspaceBrand, resolveBrandAssets } from "./brand-assets";

/**
 * The "Post baru" story for a published feed post (template-engine share-story.ts), as a PNG in
 * storage. `imageKey` is the post's picture in storage (a video's frame for reels).
 */
export async function renderShareStory(input: { workspaceId: string; imageKey: string; aspect: number; outKey: string; hint?: string }): Promise<{ storageKey: string; sticker: StorySticker }> {
  const storage = getStorageProvider();
  const brand = await loadWorkspaceBrand(input.workspaceId);
  const files = await resolveBrandAssets(brand, storage);
  const html = renderShareStoryHtml({
    imageUrl: renderAssetUrl(input.imageKey), aspect: input.aspect, logoUrl: files.primaryLogo || undefined, hint: input.hint,
    // The label takes the brand's highlight (or accent) colour, its text the brand's ink.
    accent: brand.highlight || brand.accent || undefined, accentText: brand.ink || undefined, fontOrigin: RENDER_ASSET_ORIGIN,
  });
  let lease: Awaited<ReturnType<typeof acquireRenderBrowser>> | undefined;
  let context: Awaited<ReturnType<Browser["newContext"]>> | undefined;
  try {
    lease = await acquireRenderBrowser();
    context = await lease.browser.newContext({ viewport: { width: 1080, height: 1920 }, deviceScaleFactor: 1 });
    await routeRenderAssets(context, storage);
    const page = await context.newPage();
    await page.setContent(html, { waitUntil: "networkidle" });
    await page.waitForFunction(() => document.body.dataset.layoutReady === "true", undefined, { timeout: 20_000 });
    const buffer = await page.screenshot({ type: "png", clip: { x: 0, y: 0, width: 1080, height: 1920 } });
    await storage.put(input.outKey, new Uint8Array(buffer), "image/png");
    return { storageKey: input.outKey, sticker: shareStoryLayout(input.aspect).sticker };
  } finally {
    try { await context?.close(); } finally { await lease?.release(); }
  }
}
