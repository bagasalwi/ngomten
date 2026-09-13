import fs from "node:fs/promises";
import { chromium, type Browser } from "playwright";
import { renderSlideHtml } from "./templates/mokultur-editorial";
import { getStorageProvider, StoragePath } from "@mokusocial/storage";
import { db, schema } from "@mokusocial/database";
import { eq, asc } from "drizzle-orm";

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
  const browser = await getBrowser();
  const context = await browser.newContext({
    viewport: { width: 1080, height: 1350 },
    deviceScaleFactor: 1,
  });
  const page = await context.newPage();

  const renderedFiles: RenderCarouselResult["slideFiles"] = [];

  try {
    for (let i = 0; i < slides.length; i++) {
      const slide = slides[i];
      const html = renderSlideHtml(slide.templateSlideType, {
        slideNumber: slide.position,
        totalSlides: slides.length,
        data: slide.content as Record<string, any>,
      });

      await page.setContent(html, { waitUntil: "networkidle" });

      const buffer = await page.screenshot({
        type: "png",
        clip: { x: 0, y: 0, width: 1080, height: 1350 },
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
        width: 1080,
        height: 1350,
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
    await page.close();
    await context.close();
  }
}
