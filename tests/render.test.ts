import { dbTestsAllowed } from "./helpers/db-guard";
import { describe, expect, it } from "bun:test";
import { db, schema } from "../packages/database/src";
import { contentEngine } from "../packages/content-engine/src";
import { renderCarousel, closeBrowser } from "../apps/image-renderer/src";
import { renderVideo } from "../apps/video-renderer/src";
import { getStorageProvider } from "../packages/storage/src";
import { eq } from "drizzle-orm";

describe.skipIf(!dbTestsAllowed("RUN_RENDER_DB_TESTS"))("Carousel & Video Rendering Pipeline (Sections 21-28)", () => {
  it("renders a 4-slide carousel to PNG images using Playwright", async () => {
    // 1. Create a content
    const { content } = await contentEngine.createContent({
      workspaceId: "ws_mokultur",
      title: "Perfect Blue Test Render",
      sourceType: "text",
      sourceText: "Perfect Blue 1997",
      context: "Ulasan visual dan narasi psikologis Perfect Blue 1997",
    });

    // 2. Create Carousel Output
    const output = await contentEngine.createOutput({
      contentId: content.id,
      type: "carousel",
      name: "Instagram Carousel Perfect Blue",
    });

    // 3. Render Carousel
    const renderResult = await renderCarousel(output.id);

    expect(renderResult.renderId).toBeTruthy();
    expect(renderResult.slideFiles).toHaveLength(4);

    const storage = getStorageProvider();
    for (const slide of renderResult.slideFiles) {
      expect(slide.storageKey).toContain("outputs");
      expect(slide.storageKey).toContain(".png");
      const exists = await storage.exists(slide.storageKey);
      expect(exists).toBe(true);

      const buffer = await storage.get(slide.storageKey);
      expect(buffer.length).toBeGreaterThan(1000); // Verify non-empty PNG
    }

    // Verify output status updated to rendered
    const [updatedOutput] = await db
      .select()
      .from(schema.contentOutputs)
      .where(eq(schema.contentOutputs.id, output.id));
    expect(updatedOutput.status).toBe("rendered");

    await closeBrowser();
  }, 30000);

  it("renders a video reel to MP4 using FFmpeg", async () => {
    // 1. Create a content
    const { content } = await contentEngine.createContent({
      workspaceId: "ws_mokultur",
      title: "Anime Reel Test Video",
      sourceType: "text",
      sourceText: "Anime Reel Test Video",
      context: "Reel headline video test",
    });

    // 2. Create Video Output
    const output = await contentEngine.createOutput({
      contentId: content.id,
      type: "video",
      name: "Instagram Reel Anime News",
      config: {
        headline: "Akira & Pengaruh Estetika Neo-Tokyo Terhadap Sinema Modern",
        category: "ANIME CLASSIC",
        source: "@mokultur",
      },
    });

    // 3. Render Video
    const renderResult = await renderVideo(output.id);

    expect(renderResult.renderId).toBeTruthy();
    expect(renderResult.storageKey).toContain(".mp4");

    const storage = getStorageProvider();
    const exists = await storage.exists(renderResult.storageKey);
    expect(exists).toBe(true);

    const buffer = await storage.get(renderResult.storageKey);
    expect(buffer.length).toBeGreaterThan(10000); // Verify valid MP4 file

    // Verify output status updated to rendered
    const [updatedOutput] = await db
      .select()
      .from(schema.contentOutputs)
      .where(eq(schema.contentOutputs.id, output.id));
    expect(updatedOutput.status).toBe("rendered");
  }, 30000);
});
