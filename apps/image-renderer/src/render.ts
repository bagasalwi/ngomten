import fs from "node:fs/promises";
import { chromium, type Browser } from "playwright";
import { renderSlideHtml } from "./templates/mokultur-editorial";
import { renderClassicWhiteSlideHtml } from "./templates/mokultur-white";
import { getStorageProvider, StoragePath } from "@mokusocial/storage";
import { db, schema } from "@mokusocial/database";
import { eq, asc } from "drizzle-orm";
import { renderAssetUrl, routeRenderAssets } from "./asset-route";
import { imageDesignForTemplate, renderEditorialHtml, renderMokulturNewsNewHtml, renderMokulturFactCardHtml, resolveEditorialAsset, templateRegistry } from "@mokusocial/template-engine";

let browserInstance: Browser | null = null;

async function getBrowser(): Promise<Browser> {
  if (!browserInstance) {
    const chromePath =
      process.env.CHROME_PATH ||
      (await fs.access("/usr/bin/google-chrome").then(() => "/usr/bin/google-chrome").catch(() => undefined));

    browserInstance = await chromium.launch({
      headless: true,
      executablePath: chromePath,
      args: [
        "--no-sandbox",
        "--disable-setuid-sandbox",
        "--disable-dev-shm-usage",
        "--disable-gpu",
      ],
    });
  }
  return browserInstance;
}

export async function closeBrowser(): Promise<void> {
  if (browserInstance) {
    await browserInstance.close();
    browserInstance = null;
  }
}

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
    startedAt: new Date(),
  });

  const storage = getStorageProvider();
  const design = imageDesignForTemplate(output.templateId || "");
  const dimensions = templateRegistry.get(output.templateId || "")?.dimensions;
  const width = dimensions?.width || 1080;
  const height = dimensions?.height || 1350;
  const sourceAssets = await db.select().from(schema.mediaAssets).where(eq(schema.mediaAssets.contentId, output.contentId));
  const sourceAssetMap = new Map(sourceAssets.map((asset) => [asset.id, storage.getUrl(asset.storageKey)]));
  let context: Awaited<ReturnType<Browser["newContext"]>> | undefined;

  const renderedFiles: RenderCarouselResult["slideFiles"] = [];

  try {
    const browser = await getBrowser();
    context = await browser.newContext({ viewport: { width, height }, deviceScaleFactor: 1 });
    await routeRenderAssets(context, storage);
    const page = await context.newPage();
    const brand = async (filename: string) => `data:image/png;base64,${(await fs.readFile(new URL(`../../web/static/logos/${filename}`, import.meta.url))).toString("base64")}`;
    const logoUrl = design ? await brand("logo-mokultur.png") : "";
    const footerUrl = design ? await brand("footer-mokultur.png") : "";
    const resolveImage = async (reference?: string) => {
      const asset = resolveEditorialAsset(reference, sourceAssets);
      // Diambil Chromium lewat route (lihat asset-route.ts), bukan disisipkan sebagai base64.
      return asset ? renderAssetUrl(asset.storageKey) : undefined;
    };
    for (let i = 0; i < slides.length; i++) {
      const slide = slides[i];
      const slideData = slide.content as Record<string, any>;
      const variantId = String(slide.styleOverrides?.variantId || output.config?.variantId || "classic");
      const newDesign = design && design !== "news-new" && design !== "fact-card";
      const imageUrl = design ? await resolveImage(slideData.image) : undefined;
      if (design && !imageUrl) throw new Error(`Slide ${slide.position}: pilih gambar utama sebelum render.`);
      const slideStyle = {
        ...(output.config || {}),
        ...(output.config?.editorialStyle || {}),
        ...(slide.styleOverrides || {}),
        ...(slide.styleOverrides?.editorialStyle || {}),
      };
      const html = design === "fact-card"
        ? renderMokulturFactCardHtml({
            highlight: slideData.badge, headline: slideData.title || slideData.heading,
            facts: slideData.facts, source: slideData.source, imageUrl,
            cropX: slideData.cropX, cropY: slideData.cropY, logoUrl, footerUrl, style: slideStyle,
          })
        : design === "news-new"
        ? renderMokulturNewsNewHtml({
            highlight: slideData.badge,
            headline: slideData.title || slideData.heading,
            summary: slideData.subtitle || slideData.body,
            source: slideData.source,
            images: [
              { url: imageUrl || "", cropX: slideData.cropX, cropY: slideData.cropY },
              { url: await resolveImage(slideData.secondaryImage) || "", cropX: slideData.secondaryCropX, cropY: slideData.secondaryCropY },
              { url: await resolveImage(slideData.tertiaryImage) || "", cropX: slideData.tertiaryCropX, cropY: slideData.tertiaryCropY },
            ],
            logoUrl,
            footerUrl,
            style: {
              ...(output.config || {}),
              ...(output.config?.editorialStyle || {}),
              ...(slide.styleOverrides || {}),
              ...(slide.styleOverrides?.editorialStyle || {}),
            },
          })
        : newDesign
        ? renderEditorialHtml({
            design, imageUrl, secondaryImageUrl: design === "spotlight" ? await resolveImage(slideData.secondaryImage) : undefined,
            headline: slideData.title || slideData.heading, category: slideData.badge,
            summary: slideData.subtitle || slideData.body,
            source: slideData.source, logoUrl, footerUrl,
            cropX: slideData.cropX, cropY: slideData.cropY,
            secondaryCropX: slideData.secondaryCropX, secondaryCropY: slideData.secondaryCropY,
            style: {
              ...(output.config || {}),
              ...(output.config?.editorialStyle || {}),
              ...(slide.styleOverrides || {}),
              ...(slide.styleOverrides?.editorialStyle || {}),
            },
          })
        : output.templateId === "tmpl_mokultur_white_images"
        ? renderClassicWhiteSlideHtml({
            width,
            height,
            variantId: variantId as any,
            imageUrl,
            headline: slideData.title || slideData.heading,
            category: slideData.badge || (output.config as any)?.category,
            summary: slideData.body,
            source: slideData.source,
            style: {
              ...(output.config || {}),
              ...(output.config?.editorialStyle || {}),
              ...(slide.styleOverrides || {}),
              ...(slide.styleOverrides?.editorialStyle || {}),
            },
            slideNumber: slide.position,
            totalSlides: slides.length,
          })
        : renderSlideHtml(slide.templateSlideType, {
            slideNumber: slide.position,
            totalSlides: slides.length,
            data: { ...slideData, image: sourceAssetMap.get(slideData.image) || slideData.image },
          });

      await page.setContent(html, { waitUntil: "networkidle" });
      await page.evaluate(async () => {
        await document.fonts.ready;
        await Promise.all(Array.from(document.images).map(img => img.decode()));
      });
      await page.waitForFunction(
        () => !document.querySelector("[data-adaptive-frame]") || document.body.dataset.layoutReady === "true",
        undefined,
        { timeout: 3000 },
      );

      const buffer = await page.screenshot({
        type: "png",
        clip: { x: 0, y: 0, width, height },
      });

      const storageKey = StoragePath.carouselSlide(
        output.contentId,
        outputId,
        slide.position,
        "png"
      );

      await storage.put(storageKey, buffer, "image/png");

      // Save MediaAsset record
      const assetId = `ast_${Date.now()}_${slide.position}_${Math.random().toString(36).slice(2, 5)}`;
      await db.insert(schema.mediaAssets).values({
        id: assetId,
        contentId: output.contentId,
        outputId,
        role: "render",
        type: "image",
        mimeType: "image/png",
        storageKey,
        originalFilename: `slide-${String(slide.position).padStart(2, "0")}.png`,
        width,
        height,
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

    // Update output status to RENDERED
    await db
      .update(schema.contentOutputs)
      .set({
        status: "rendered",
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
    await context?.close();
  }
}
