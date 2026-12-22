import { loadWorkspaceBrand, resolveBrandAssets } from "./brand-assets";
import type { Browser } from "playwright";
import { acquireRenderBrowser } from "./browser";
export { resetRenderBrowser as closeBrowser } from "./browser";
import { renderSlideHtml } from "./templates/editorial-v1";
import { renderClassicWhiteSlideHtml } from "./templates/classic-white-slide";
import { getStorageProvider } from "@ngomten/storage";
import { db, schema } from "@ngomten/database";
import { eq, asc } from "drizzle-orm";
import { RENDER_ASSET_ORIGIN, renderAssetUrl, routeRenderAssets } from "./asset-route";
import { cleanPageNeedsPhoto, familyPage, imageDesignForTemplate, isCleanPhotoPage, isExtraPageType, mediaLayoutOf, mergeSlideStyle, pageContext, PAGE_LAYOUT_DESIGNS, rankingCanvasSize, rankingContentIssue, renderImageSlideHtml, resolveEditorialAsset, templateRegistry, validReelsBrandUrl, layerDocSize, normalizeLayerDoc } from "@ngomten/template-engine";

export interface RenderCarouselResult {
  renderId: string;
  outputId: string;
  slideFiles: {
    slideId: string;
    position: number;
    storageKey: string;
    url: string;
  }[];
}

async function workspaceIdForContentId(contentId: string): Promise<string | null> {
  const [row] = await db.select({ workspaceId: schema.contents.workspaceId }).from(schema.contents).where(eq(schema.contents.id, contentId)).limit(1);
  return row?.workspaceId ?? null;
}

export async function renderCarousel(outputId: string): Promise<RenderCarouselResult> {
  const [output] = await db
    .select()
    .from(schema.contentOutputs)
    .where(eq(schema.contentOutputs.id, outputId))
    .limit(1);

  if (!output) throw new Error(`Output ${outputId} not found`);

  // 1. Fetch all slides in position order
  const slides = await db
    .select()
    .from(schema.carouselSlides)
    .where(eq(schema.carouselSlides.outputId, outputId))
    .orderBy(asc(schema.carouselSlides.position));

  if (slides.length === 0) {
    throw new Error(`Output ${outputId} has no slides to render`);
  }

  // 2. Create Render Record in DB
  const renderId = `rnd_${Date.now()}_${Math.random().toString(36).slice(2, 6)}`;
  await db.insert(schema.renders).values({
    id: renderId,
    outputId,
    type: "carousel",
    templateId: output.templateId,
    templateVersion: output.templateVersion || 1,
    input: { totalSlides: slides.length },
    status: "rendering",
    executor: "server",
    startedAt: new Date(),
  });

  const storage = getStorageProvider();
  const design = imageDesignForTemplate(output.templateId || "");
  const dimensions = templateRegistry.get(output.templateId || "")?.dimensions;
  // Ranking List picks its canvas (4:5 or 9:16) in the page style; the others have the template's.
  const layerDoc = design === "layers" ? normalizeLayerDoc((output.config as Record<string, any>)?.layerDoc) : null;
  const canvasFor = (style: Record<string, any>) => design === "ranking-list" ? rankingCanvasSize(style)
    : layerDoc && "doc" in layerDoc ? layerDocSize(layerDoc.doc)
    : { width: dimensions?.width || 1080, height: dimensions?.height || 1350 };
  const { width, height } = canvasFor(mergeSlideStyle(output.config as Record<string, any>, slides[0].styleOverrides as Record<string, any>));
  const sourceAssets = await db.select().from(schema.mediaAssets).where(eq(schema.mediaAssets.contentId, output.contentId));
  const sourceAssetMap = new Map(sourceAssets.map((asset) => [asset.id, storage.getUrl(asset.storageKey)]));
  let lease: Awaited<ReturnType<typeof acquireRenderBrowser>> | undefined;
  let context: Awaited<ReturnType<Browser["newContext"]>> | undefined;

  const renderedFiles: RenderCarouselResult["slideFiles"] = [];

  try {
    lease = await acquireRenderBrowser();
    context = await lease.browser.newContext({ viewport: { width, height }, deviceScaleFactor: 1 });
    await routeRenderAssets(context, storage);
    const page = await context.newPage();
    // The output's workspace brand: its logos and social footer as data URIs, its texts as is.
    const brand = await loadWorkspaceBrand(await workspaceIdForContentId(output.contentId));
    const brandFiles = design ? await resolveBrandAssets(brand, storage) : undefined;
    const logoUrl = brandFiles?.primaryLogo || "";
    const logoAltUrl = design === "single-image" || design === "quote-card" || design === "tweet-card" || design === "ranking-list" || design === "classic" ? brandFiles?.secondaryLogo || "" : "";
    const footerUrl = brandFiles?.socialFooter || "";
    const resolveImage = async (reference?: string) => {
      const asset = resolveEditorialAsset(reference, sourceAssets);
      // Diambil Chromium lewat route (lihat asset-route.ts), bukan disisipkan sebagai base64.
      return asset ? renderAssetUrl(asset.storageKey) : undefined;
    };
    // A title logo: an upload from /api/branding/upload (through the render route) or a content image.
    const resolveLogo = async (reference?: string) => typeof reference === "string" && reference.startsWith("/api/storage/branding/") && validReelsBrandUrl(reference)
      ? renderAssetUrl(reference.replace(/^\/api\/storage\//, ""))
      : resolveImage(reference);
    for (let i = 0; i < slides.length; i++) {
      const slide = slides[i];
      const variantId = String(slide.styleOverrides?.variantId || output.config?.variantId || "classic");
      const slideStyle = mergeSlideStyle(output.config as Record<string, any>, slide.styleOverrides as Record<string, any>);
      // Cahaya and Arcade: the page's number and, in a Panorama, the photo it shares with its neighbour.
      const { content: slideData, ...pagePlace } = pageContext(design, slides, i, slideStyle);
      const ranking = design === "ranking-list";
      // Ranking List: no main image; every row has its own (optional) still and title logo.
      const imageUrl = design && !ranking ? await resolveImage(slideData.image) : undefined;
      // Classic's quote, text and closing pages need no photo (the quote's speaker photo is optional).
      const pageType = slide.templateSlideType;
      const family = familyPage(design, pageType, slideStyle);
      const pageDesign = Boolean(design) && (PAGE_LAYOUT_DESIGNS as readonly string[]).includes(design!);
      const photoOptional = (pageDesign && (pageType === "textOnly" || (["quote", "closing"].includes(pageType) && (design === "classic" || slideData.pageLayout === true))))
        // Tweet: a tweet may have no photo.
        || design === "tweet-card"
        // Bincang: only Kabar kultur and the carousel's item slides draw a photo.
        || (design === "bincang" && !(slideStyle.nkLayout === "kabar" || (slideStyle.nkLayout === "carousel" && pageType === "textImage")) && !cleanPageNeedsPhoto(pageType))
        // Stiker kit: Hot Take, quote and CTA pages draw no photo; of its extra pages only Angka event and Rundown.
        || (design === "stiker" && (isExtraPageType(pageType) ? !cleanPageNeedsPhoto(pageType) : (["quote", "closing"].includes(pageType) || (pageType === "cover" && slideStyle.mkLayout === "hottake"))))
        // Kutipan + Gambar: a quote may stand without its pictures (its picture and product pages need one).
        || (design === "clean" && slideStyle.cleanLayout === "kutipan" && !cleanPageNeedsPhoto(pageType))
        // Angka event and Rundown draw no photo in either clean layout.
        || (design === "clean" && ["eventStats", "eventRundown"].includes(pageType))
        // Cahaya and Arcade: number and data pages, the mascot's pages and closing pages draw no photo.
        || family?.needsPhoto === false;
      const pageIssue = family?.issue(slideData);
      if (pageIssue) throw new Error(`Slide ${slide.position}: ${pageIssue}`);
      // Builder designs may have no photo layer at all.
      if (design && !ranking && design !== "layers" && !imageUrl && !photoOptional) throw new Error(`Slide ${slide.position}: pilih gambar utama sebelum render.`);
      const rankingIssue = ranking ? rankingContentIssue(slideData, slideStyle) : null;
      if (rankingIssue) throw new Error(rankingIssue);
      const rows: any[] = ranking && Array.isArray(slideData.rows) ? slideData.rows : [];
      const rowImages = ranking ? await Promise.all(rows.map((row) => resolveImage(row?.image || undefined))) : undefined;
      const rowLogos = ranking ? await Promise.all(rows.map((row) => row?.titleMode === "logo" ? resolveLogo(row?.titleLogo || undefined) : undefined)) : undefined;
      const canvas = canvasFor(slideStyle);
      if (canvas.width !== page.viewportSize()?.width || canvas.height !== page.viewportSize()?.height) await page.setViewportSize(canvas);
      // Uploaded footers live in storage; serve them through the render route like source images.
      const customFooter = slideStyle.footerType === "custom" && slideStyle.customFooterUrl && validReelsBrandUrl(slideStyle.customFooterUrl)
        ? renderAssetUrl(String(slideStyle.customFooterUrl).replace(/^\/api\/storage\//, ""))
        : undefined;
      const html = design
        ? renderImageSlideHtml({
            design,
            slideType: slide.templateSlideType,
            content: slideData,
            images: {
              primary: imageUrl,
              // Hanya resolve slot yang dipakai desainnya: referensi lama yang basi di slot
              // tak terpakai tidak boleh menggagalkan render (perilaku sebelumnya).
              secondary: family?.secondPhoto || design === "spotlight" || design === "news-new" || ((design === "layers" || design === "bincang" || design === "clean" || (design === "stiker" && isCleanPhotoPage(pageType))) && Boolean(slideData.secondaryImage)) || (["classic", "cinema", "notes", "news-poster"].includes(design!) && mediaLayoutOf(slideData.mediaLayout) !== "single") || (pageDesign && ["twoImage", "grid4"].includes(pageType)) ? await resolveImage(slideData.secondaryImage) : undefined,
              tertiary: design === "news-new" || (design === "layers" && Boolean(slideData.tertiaryImage)) || (pageDesign && pageType === "grid4") || ((design === "clean" || design === "bincang" || design === "stiker") && isCleanPhotoPage(pageType) && Boolean(slideData.tertiaryImage)) ? await resolveImage(slideData.tertiaryImage) : undefined,
              quaternary: (pageDesign && pageType === "grid4") || ((design === "clean" || design === "bincang" || design === "stiker") && isCleanPhotoPage(pageType) && Boolean(slideData.quaternaryImage)) ? await resolveImage(slideData.quaternaryImage) : undefined,
              rows: rowImages,
              rowLogos,
            },
            logoUrl,
            logoAltUrl,
            footerUrl,
            customFooterUrl: customFooter,
            brand: brandFiles?.brand ?? brand,
            style: slideStyle,
            // Fonts through the render route (routeRenderAssets), like the images.
            fontOrigin: RENDER_ASSET_ORIGIN,
            slideNumber: i + 1,
            slideCount: slides.length,
            ...pagePlace,
          })
        : output.templateId === "tmpl_classic_white_images"
        ? renderClassicWhiteSlideHtml({
            width,
            height,
            variantId: variantId as any,
            imageUrl,
            headline: slideData.title || slideData.heading,
            category: slideData.badge || (output.config as any)?.category,
            summary: slideData.body,
            source: slideData.source,
            style: slideStyle,
            slideNumber: slide.position,
            totalSlides: slides.length,
            brand: brandFiles?.brand ?? brand,
            fontOrigin: RENDER_ASSET_ORIGIN,
          })
        : renderSlideHtml(slide.templateSlideType, {
            slideNumber: slide.position,
            totalSlides: slides.length,
            data: { ...slideData, image: sourceAssetMap.get(slideData.image) || slideData.image },
            brand: brandFiles?.brand ?? brand,
            imageSources: { renderOrigin: RENDER_ASSET_ORIGIN, publicBase: process.env.STORAGE_PUBLIC_URL_BASE },
          });

      await page.setContent(html, { waitUntil: "networkidle" });
      await page.evaluate(async () => {
        await document.fonts.ready;
        await Promise.all(Array.from(document.images).map(img => img.decode()));
      });
      await page.waitForFunction(
        () => (!document.querySelector("[data-adaptive-frame]") || document.body.dataset.layoutReady === "true") && document.body.dataset.highlightReady !== "false",
        undefined,
        { timeout: 3000 },
      );
      // The ranking document lists the texts that do not fit even at their smallest size.
      const overflow = ranking ? await page.evaluate(() => document.body.dataset.overflow || "") : "";
      if (overflow) throw new Error(overflow);

      const buffer = await page.screenshot({
        type: "png",
        clip: { x: 0, y: 0, width: canvas.width, height: canvas.height },
      });

      // One file per render, like the browser's renders: the page and the downloads pick the
      // active render's files by renderId, and rendered-file cleanup treats both the same.
      const storageKey = `renders/${outputId}/${renderId}/slide-${String(slide.position).padStart(3, "0")}.png`;

      await storage.put(storageKey, buffer, "image/png");

      // Save MediaAsset record
      const assetId = `ast_${Date.now()}_${slide.position}_${Math.random().toString(36).slice(2, 5)}`;
      await db.insert(schema.mediaAssets).values({
        id: assetId,
        contentId: output.contentId,
        outputId,
        renderId,
        position: slide.position,
        role: "render",
        type: "image",
        mimeType: "image/png",
        storageKey,
        originalFilename: `slide-${String(slide.position).padStart(2, "0")}.png`,
        width: canvas.width,
        height: canvas.height,
      });

      renderedFiles.push({
        slideId: slide.id,
        position: slide.position,
        storageKey,
        url: storage.getUrl(storageKey),
      });
    }

    // Update render status
    await db
      .update(schema.renders)
      .set({
        status: "completed",
        completedAt: new Date(),
      })
      .where(eq(schema.renders.id, renderId));

    // Update output status to RENDERED; this render's files are the ones the page and downloads show.
    await db
      .update(schema.contentOutputs)
      .set({
        status: "rendered",
        activeRenderId: renderId,
        updatedAt: new Date(),
      })
      .where(eq(schema.contentOutputs.id, outputId));

    return {
      renderId,
      outputId,
      slideFiles: renderedFiles,
    };
  } catch (err: any) {
    await db
      .update(schema.renders)
      .set({
        status: "failed",
        error: err.message || String(err),
      })
      .where(eq(schema.renders.id, renderId));

    await db
      .update(schema.contentOutputs)
      .set({ status: "failed", updatedAt: new Date() })
      .where(eq(schema.contentOutputs.id, outputId));

    throw err;
  } finally {
    try { await context?.close(); } finally { await lease?.release(); }
  }
}
