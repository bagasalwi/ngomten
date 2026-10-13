import { describe, expect, it } from "bun:test";
import {
  isCaptionTrigger,
  renderStructuredCaption,
  validateStructuredCaption,
  normalizeCaptionText,
  captionEngine,
} from "../packages/caption-engine/src";
import { supportsOutput, publishingCoordinator, InstagramPublisher, FacebookPublisher, TikTokPublisher, resolvePublicMediaUrl } from "../packages/publishing/src";
import { Platform, ContentType } from "../packages/shared/src";
import { LocalStorageProvider, StoragePath } from "../packages/storage/src";
import { XSourceAdapter, UploadSourceAdapter } from "../packages/source-adapters/src";
import { MOKULTUR_CAPTION, MOKULTUR_DISCLAIMER } from "./helpers/mokultur-caption";

describe("Caption Engine & MOKULTUR CAPTION Specification", () => {
  it("detects a profile's trigger (Mokultur's: MOKULTUR CAPTION) case-insensitively", () => {
    const trigger = MOKULTUR_CAPTION.profile.trigger;
    expect(isCaptionTrigger("MOKULTUR CAPTION Perfect Blue", trigger)).toBe(true);
    expect(isCaptionTrigger("buat caption MOKULTUR CAPTION dari context ini", trigger)).toBe(true);
    expect(isCaptionTrigger("mokultur caption", trigger)).toBe(true);
    expect(isCaptionTrigger("MoKuLtUr   CaPtIoN", trigger)).toBe(true);
    expect(isCaptionTrigger("random caption request", trigger)).toBe(false);
    expect(isCaptionTrigger("random caption request", "")).toBe(false);
  });

  it("normalizes caption and eliminates forbidden em dashes", () => {
    const raw = "Sebuah narasi — yang sangat mendalam – bagi penggemar";
    const cleaned = normalizeCaptionText(raw);
    expect(cleaned).not.toContain("—");
    expect(cleaned).toContain(",");
  });

  it("validates compliant MOKULTUR CAPTION", () => {
    const validCaption = {
      headline: "Perfect Blue dan Ketakutan Menjadi Versi Diri yang Diinginkan Orang Lain",
      hook: "Ada rasa dingin yang aneh setiap kali kita mengingat kembali karya Satoshi Kon ini.",
      body: "Narasi yang dibangun membawa kita menyelami kerapuhan identitas di bawah sorotan publik.",
      metadata: {
        title: "Perfect Blue",
        studio: "Madhouse",
        genreStatus: "Psychological Thriller / Classic Film",
        release: "1997-02-28",
      },
      engagement: "Kalau kamu pertama kali nonton Perfect Blue, bagian mana yang paling membekas?",
      copyright: ["© 1997 Satoshi Kon / Madhouse / Rex Entertainment"],
      disclaimer: MOKULTUR_DISCLAIMER,
      hashtags: ["#perfectblue", "#satoshikon", "#animefilm", "#animeclassic", "#mokultur"],
      renderedCaption: "",
    };

    const val = validateStructuredCaption(validCaption);
    expect(val.isValid).toBe(true);
    expect(val.errors).toHaveLength(0);
  });

  it("rejects non-compliant captions (wrong hashtags count, em dash, wrong disclaimer)", () => {
    const invalidCaption = {
      headline: "Title",
      hook: "Short hook here",
      body: "Secara Analitis, film ini bagus.", // Forbidden phrase
      metadata: { title: "Test" },
      engagement: "Bagian mana yang kamu suka?",
      copyright: [],
      disclaimer: "Wrong disclaimer",
      hashtags: ["#UPPERCASE", "#two", "#three"], // Not 5, uppercase
      renderedCaption: "",
    };

    const val = validateStructuredCaption(invalidCaption, { disclaimer: MOKULTUR_DISCLAIMER });
    expect(val.isValid).toBe(false);
    expect(val.errors.some((e) => e.includes("Secara Analitis"))).toBe(true);
    expect(val.errors.some((e) => e.includes("Disclaimer must exactly match"))).toBe(true);
    expect(val.errors.some((e) => e.includes("exactly 5 hashtags"))).toBe(true);
    expect(val.errors.some((e) => e.includes("all lowercase"))).toBe(true);
  });

  it("generates full compliant caption via captionEngine", async () => {
    const res = await captionEngine.generate({ ...MOKULTUR_CAPTION,
      context: "Perfect Blue anime film karya Satoshi Kon",
      trigger: "MOKULTUR CAPTION",
    });

    expect(res.headline).toBeTruthy();
    expect(res.metadata.title).toBe("Perfect Blue");
    expect(res.metadata.studio).toBe("Madhouse");
    expect(res.disclaimer).toBe(MOKULTUR_DISCLAIMER);
    expect(res.hashtags).toHaveLength(5);
    for (const tag of res.hashtags) {
      expect(tag).toBe(tag.toLowerCase());
    }

    const val = validateStructuredCaption(res, { disclaimer: MOKULTUR_DISCLAIMER });
    expect(val.isValid).toBe(true);
  });
});

describe("Publishing & Safety Enforcement (Section 53 & 58)", () => {
  it("enforces platform compatibility rules", () => {
    // Carousel: Instagram (yes), Facebook (yes), TikTok (no)
    expect(supportsOutput(Platform.INSTAGRAM, ContentType.CAROUSEL)).toBe(true);
    expect(supportsOutput(Platform.FACEBOOK, ContentType.CAROUSEL)).toBe(true);
    expect(supportsOutput(Platform.TIKTOK, ContentType.CAROUSEL)).toBe(false);

    // Video: Instagram (yes), Facebook (yes), TikTok (yes)
    expect(supportsOutput(Platform.INSTAGRAM, ContentType.VIDEO)).toBe(true);
    expect(supportsOutput(Platform.FACEBOOK, ContentType.VIDEO)).toBe(true);
    expect(supportsOutput(Platform.TIKTOK, ContentType.VIDEO)).toBe(true);
  });

  it("blocks publishing when content is not approved (Section 58)", async () => {
    // Attempting to publish an unapproved publication must throw safety error
    await expect(publishingCoordinator.executePublish("non_existent_or_unapproved")).rejects.toThrow();
  });

  it("handles Instagram Reels auto publish with graph.instagram.com and collab accounts", async () => {
    const igPub = new InstagramPublisher();

    // 1. Verify URL resolution
    const resolvedUrl = resolvePublicMediaUrl("/api/storage/uploads/video.mp4", "https://app.mokultur.com");
    expect(resolvedUrl).toBe("https://app.mokultur.com/api/storage/uploads/video.mp4");

    // 2. Verify publish simulation with graph.instagram.com & collaborators
    const mockPub: any = {
      id: "pub_test_ig_collab",
      platform: "instagram",
      settings: {
        apiBaseUrl: "https://graph.instagram.com/v20.0",
        collaborators: ["@ngobrolinkultur"],
      },
    };

    const res = await igPub.publish(
      mockPub,
      ["/api/storage/content/1/outputs/1/video/render.mp4"],
      "Momen seru anime #mokultur",
      {
        socialAccount: {
          id: "soc_ig",
          externalAccountId: "1784140001",
          credentialData: JSON.stringify({ token: "mock_test_token" }),
          metadata: { apiBaseUrl: "https://graph.instagram.com/v20.0" },
        },
        publicBaseUrl: "https://app.mokultur.com",
      }
    );

    expect(res.success).toBe(true);
    expect(res.metadata?.apiBaseUrl).toBe("https://graph.instagram.com/v20.0");
    expect(res.metadata?.collaborators).toEqual(["ngobrolinkultur"]);
    expect(res.publishedUrl).toContain("instagram.com/p/");
  });

  it("simulated Facebook/TikTok posts link to the publishing account, not to a fixed media", async () => {
    const publication: any = { id: "pub_test", platform: "tiktok" };
    const tiktok = await new TikTokPublisher().publish(publication, ["https://example.invalid/v.mp4"], "caption", {
      socialAccount: { platform: "tiktok", displayName: "Seputar Otaku", externalAccountId: "tt_1", credentialData: "mock_tt", metadata: { username: "@seputarotaku" } },
    });
    expect(tiktok.publishedUrl).toStartWith("https://www.tiktok.com/@seputarotaku/video/");
    const facebook = await new FacebookPublisher().publish({ ...publication, platform: "facebook" }, ["https://example.invalid/i.png"], "caption", {
      socialAccount: { platform: "facebook", displayName: "Seputar Otaku", externalAccountId: "fb_page_42", credentialData: "mock_fb", metadata: {} },
    });
    expect(facebook.publishedUrl).toStartWith("https://facebook.com/fb_page_42/posts/");
    expect(`${tiktok.publishedUrl} ${facebook.publishedUrl}`).not.toMatch(/mokultur/i);
  });
});

describe("Storage Path & Provider (Section 11)", () => {
  it("generates consistent storage keys per Section 11", () => {
    expect(StoragePath.sourceMedia("cnt_1", "photo.jpg")).toBe("content/cnt_1/source/photo.jpg");
    expect(StoragePath.carouselSlide("cnt_1", "out_1", 1)).toBe("content/cnt_1/outputs/out_1/carousel/slide-01.png");
    expect(StoragePath.videoOutput("cnt_1", "out_1", 2)).toBe("content/cnt_1/outputs/out_1/video/render-v2.mp4");
  });

  it("can write and read with LocalStorageProvider", async () => {
    const storage = new LocalStorageProvider("./storage/test_uploads");
    const testKey = "test/sample.txt";
    await storage.put(testKey, Buffer.from("Hello Mokusocial"));
    expect(await storage.exists(testKey)).toBe(true);

    const data = await storage.get(testKey);
    expect(data.toString()).toBe("Hello Mokusocial");

    await storage.delete(testKey);
    expect(await storage.exists(testKey)).toBe(false);
  });
});

describe("Source Adapters (Section 8 & 9)", () => {
  const xAdapter = new XSourceAdapter();
  const uploadAdapter = new UploadSourceAdapter();

  it("handles X / Twitter URLs correctly", () => {
    expect(xAdapter.canHandle("https://x.com/Nintendo/status/1234567890")).toBe(true);
    expect(xAdapter.canHandle("https://twitter.com/mokultur/status/9876543210")).toBe(true);
    expect(xAdapter.canHandle("https://youtube.com/watch?v=123")).toBe(false);
  });

  it("handles manual upload URLs", () => {
    expect(uploadAdapter.canHandle("upload://custom-asset-1")).toBe(true);
    expect(uploadAdapter.canHandle("manual://context-note")).toBe(true);
  });

  it("fetches source data from X URL", async () => {
    const result = await xAdapter.fetch("https://x.com/Nintendo/status/1234567890");
    expect(result.platform).toBe("x");
    expect(result.externalId).toBe("1234567890");
    expect(result.media.length).toBeGreaterThanOrEqual(1);
  });
});
