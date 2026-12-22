import path from "node:path";
import { applyFfmpegResourceLimits } from "../../../packages/media-processing/src/quality";
import type { Browser } from "playwright";
import type { StorageProvider } from "@ngomten/storage";
import { renderReelsCardHtml, reelsCardOverflow, reelsCardVideoFilter, reelsInserts, reelsLogoTimed, resolveEditorialAsset, resolveReelsCard, validateReelsCard, type BrandRenderAssets, type ReelsCardConfig, type ReelsCardAssets, videoCutInputArgs, type VideoTrimRange } from "@ngomten/template-engine";
import { renderAssetUrl, routeRenderAssets } from "../../image-renderer/src/asset-route";

/** An image of the content a Sisipan gambar may show (the render checks the asset belongs to the content). */
export interface OwnedAsset { id: string; type: string; storageKey: string }

/**
 * Both captures use the same document and measured layout as the live preview. `brand` is the
 * output's workspace brand with its images as data URIs (resolveBrandRenderAssets). The inserts
 * (config.inserts) are captured one PNG each into `options.insertsDir`, in config order; the paths
 * come back for reelsCardFfmpegArgs. Their images are served from storage (routeRenderAssets).
 */
export async function captureReelsCard(
  browser: Browser, config: ReelsCardConfig, storage: StorageProvider, logoPath: string, cardPath: string, brand: BrandRenderAssets,
  options: { insertsDir?: string; ownedAssets?: OwnedAsset[] } = {},
): Promise<string[]> {
  const issue = validateReelsCard(config);
  if (issue) throw new Error(issue);
  const branding = async (url: string) => {
    const key = url.replace(/^\/api\/storage\//, "");
    if (!await storage.exists(key)) throw new Error("Gambar branding tidak ditemukan. Unggah ulang logo/footer.");
    const mime = key.endsWith(".svg") ? "image/svg+xml" : key.endsWith(".webp") ? "image/webp" : /\.jpe?g$/i.test(key) ? "image/jpeg" : "image/png";
    return `data:${mime};base64,${(await storage.get(key)).toString("base64")}`;
  };
  const inserts = reelsInserts(config);
  const insertImages: Record<string, string> = {};
  for (const insert of inserts) {
    let asset: OwnedAsset | undefined;
    try { asset = resolveEditorialAsset(insert.assetId, options.ownedAssets ?? []); } catch { asset = undefined; }
    if (!asset || !(await storage.exists(asset.storageKey))) throw new Error("Gambar sisipan tidak ditemukan dalam aset konten ini. Pilih ulang gambarnya di Sisipan gambar.");
    insertImages[insert.assetId] = renderAssetUrl(asset.storageKey);
  }
  const assets: ReelsCardAssets = {
    ...brand,
    customLogo: config.logoType === "custom" ? await branding(config.customLogoUrl || "") : undefined,
    customFooter: config.footerType === "custom" ? await branding(config.customFooterUrl || "") : undefined,
    insertImages,
  };
  const page = await browser.newPage({ viewport: { width: 1080, height: 1920 }, deviceScaleFactor: 1 });
  try {
    // All required inputs are embedded or served from storage. Block unexpected requests from uploaded SVGs
    // (routes registered later are tried first, so the storage route wins for its origin).
    await page.route("**/*", route => route.request().url().startsWith("data:") ? route.continue() : route.abort());
    if (inserts.length) await routeRenderAssets(page, storage);
    await page.setContent(renderReelsCardHtml(config, "all", assets));
    await page.evaluate(async () => {
      await document.fonts.load("400 64px Inter");
      await document.fonts.load("700 64px Inter");
      await document.fonts.ready;
      await Promise.all(Array.from(document.images).map(img => img.decode()));
      if (!document.fonts.check("400 64px Inter")) throw new Error("Font Inter gagal dimuat.");
    });
    const overflow = await page.evaluate(`(${reelsCardOverflow.toString()})(document)`);
    if (overflow) throw new Error(String(overflow));
    // One layer at a time: logo, card, then each insert alone.
    const show = (logo: boolean, card: boolean, insert: string | null) => page.evaluate(([logo, card, insert]) => {
      const set = (el: Element | null, on: boolean) => { if (el) (el as HTMLElement).style.visibility = on ? "visible" : "hidden"; };
      set(document.getElementById("reels-logo"), logo);
      set(document.getElementById("reels-card"), card);
      for (const el of Array.from(document.querySelectorAll("[data-insert]"))) set(el, (el as HTMLElement).dataset.insert === insert);
    }, [logo, card, insert] as const);
    await show(true, false, null);
    await page.screenshot({ path: logoPath, omitBackground: true });
    await show(false, true, null);
    await page.screenshot({ path: cardPath, omitBackground: true });
    const files: string[] = [];
    for (const [index, insert] of inserts.entries()) {
      const file = path.join(options.insertsDir ?? path.dirname(cardPath), `insert-${index}.png`);
      await show(false, false, insert.id);
      await page.screenshot({ path: file, omitBackground: true });
      files.push(file);
    }
    return files;
  } finally {
    await page.close();
  }
}

/**
 * Inputs: 0 the media (a video seeks to mediaTrimStart first: Potong video), 1 the logo PNG, 2 the
 * card PNG, 3… one looped PNG per insert; a silent track last for a still. `duration` is the reel's
 * length (reelsCardOutputDuration). `cut` when the video plays in pieces: `config` then has its times
 * in the reel's seconds (cutConfig) and input 0 reads the first piece.
 */
export function reelsCardFfmpegArgs(input: string, isVideo: boolean, logo: string, card: string, output: string, config: ReelsCardConfig, duration: number, crf: number, preset: string, inserts: string[] = [], cut?: VideoTrimRange | null): string[] {
  const trim = isVideo ? Math.max(0, Number(config.mediaTrimStart) || 0) : 0;
  // A fading timed logo needs frames over time: its PNG is looped (the filter's fade reads the stream's clock).
  const logoLoop = reelsLogoTimed(config) && resolveReelsCard(config).logoFade;
  const args = ["-y", ...(isVideo ? cut?.pieces ? videoCutInputArgs(cut) : (trim > 0 ? ["-ss", String(Math.round(trim * 1000) / 1000)] : []) : ["-loop", "1", "-framerate", "30"]), "-i", input,
    ...(logoLoop ? ["-loop", "1", "-framerate", "30"] : []), "-i", logo, "-i", card];
  for (const file of inserts) args.push("-loop", "1", "-framerate", "30", "-i", file);
  if (!isVideo) args.push("-f", "lavfi", "-i", "anullsrc=channel_layout=stereo:sample_rate=44100");
  args.push("-filter_complex", reelsCardVideoFilter(config, duration), "-map", "[out]", "-map", isVideo ? "0:a?" : `${3 + inserts.length}:a`,
    "-t", String(duration), "-c:v", "libx264", "-preset", preset, "-crf", String(crf), "-pix_fmt", "yuv420p", "-r", "30",
    "-c:a", "aac", "-b:a", "192k", "-movflags", "+faststart", output);
  return applyFfmpegResourceLimits(args);
}
