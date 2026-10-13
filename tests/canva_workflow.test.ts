import { dbTestsAllowed } from "./helpers/db-guard";
import { describe, it, expect, beforeAll } from "bun:test";
import { db, schema } from "../packages/database/src";
import { mediaProcessingService } from "../packages/media-processing/src";
import { renderVideo } from "../apps/video-renderer/src";
import { captionEngine } from "../packages/caption-engine/src";
import { eq } from "drizzle-orm";
import { getStorageProvider, StoragePath } from "../packages/storage/src";

describe.skipIf(!dbTestsAllowed("RUN_CANVA_DB_TESTS"))("Canva-Style News Video & Custom Notes Workflow", () => {
  const contentId = `cnt_canva_test_${Date.now()}`;
  const outputId = `out_news_reel_${Date.now()}`;

  beforeAll(async () => {
    // 1. Create content
    await db.insert(schema.contents).values({
      id: contentId,
      workspaceId: "ws_mokultur",
      sourceKey: `x:987654321:${contentId}`,
      title: "Ghibli Terbaru Diumumkan",
      sourceType: "x",
      sourceUrl: "https://x.com/Nintendo/status/987654321",
      sourceExternalId: "987654321",
      sourceText: "Breaking news: Studio Ghibli merilis teaser karya terbaru dengan visual menakjubkan.",
      context: "Ulasan mendalam film animasi legendaris dan kabar proyek teranyar.",
      contentStatus: "draft",
      createdBy: "usr_admin",
    });

    // 2. Put a mock source image/video asset
    const storage = getStorageProvider();
    const assetId = `ast_test_media_${Date.now()}`;
    const dummyBuffer = Buffer.from(
      "iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mNk+M9QDwADhgGAWjR9awAAAABJRU5ErkJggg==",
      "base64"
    );
    const storageKey = StoragePath.sourceMedia(contentId, "teaser.png");
    await storage.put(storageKey, dummyBuffer, "image/png");

    await db.insert(schema.mediaAssets).values({
      id: assetId,
      contentId,
      role: "source",
      type: "image",
      mimeType: "image/png",
      storageKey,
      originalFilename: "teaser.png",
      width: 1080,
      height: 720,
    });

    // 3. Create News Reel Output configured via Canva Editor
    await db.insert(schema.contentOutputs).values({
      id: outputId,
      contentId,
      type: "video",
      name: "Berita: Headline Atas (News Reel)",
      status: "draft",
      templateId: "tmpl_news_headline_atas",
      templateVersion: 1,
      config: {
        aspectRatio: "9:16",
        layoutStyle: "headline-top",
        category: "BERITA KULTUR",
        categoryBg: "#F1FF32",
        categoryColor: "#000000",
        headline: "STUDIO GHIBLI UMUMKAN KARYA TERBARU",
        headlineBg: "transparent",
        headlineColor: "#FFFFFF",
        headlineSize: 48,
        subtitle: "Sebuah karya yang ditunggu-tunggu setelah penantian bertahun-tahun.",
        subtitleColor: "#E2E8F0",
        source: "Sumber: X / @GhibliUSA",
        watermark: "MOKULTUR",
        mediaAssetId: assetId,
        mediaFit: "blur-backdrop",
        mediaScale: 1.0,
        mediaOffsetY: 0,
        blurIntensity: 25,
      },
    });
  });

  it("generates caption incorporating custom notes instructions", async () => {
    const customNotes = "Soroti aspek visual legendaris Hayao Miyazaki, ajak audiens opini di komentar.";
    const result = await captionEngine.generate({
      context: "Studio Ghibli karya terbaru Hayao Miyazaki",
      trigger: "MOKULTUR CAPTION",
      customNotes,
    });

    expect(result.headline).toBeTruthy();
    expect(result.renderedCaption).toContain(result.headline);
    expect(result.renderedCaption).toContain("This content is for informational and entertainment purposes only.");
    expect(result.renderedCaption.includes("—")).toBe(false); // strictly no em dash
    expect(result.hashtags.length).toBe(5);
  });

  it("renders 1080x1920 MP4 news reel with Playwright overlay & FFmpeg blurred backdrop", async () => {
    const renderRes = await renderVideo(outputId);
    expect(renderRes.renderId).toBeTruthy();
    expect(renderRes.outputId).toBe(outputId);
    expect(renderRes.storageKey).toContain(".mp4");

    const [updatedOutput] = await db
      .select()
      .from(schema.contentOutputs)
      .where(eq(schema.contentOutputs.id, outputId));

    expect(updatedOutput.status).toBe("rendered");

    const storage = getStorageProvider();
    const exists = await storage.exists(renderRes.storageKey);
    expect(exists).toBe(true);

    const videoBuffer = await storage.get(renderRes.storageKey);
    expect(videoBuffer.length).toBeGreaterThan(1000);
  }, 20000);
});
