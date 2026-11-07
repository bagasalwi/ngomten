import { describe, expect, it } from "bun:test";
import {
  buildSourceKey,
  deriveInitialTitle,
  getContentCompletionStatus,
  inferMediaType,
  requireUploadContext,
  selectPrimaryVideo,
} from "../packages/content-engine/src";

describe("one source to one content identity", () => {
  it("canonicalizes equivalent X status URLs to the same source key", () => {
    expect(buildSourceKey({ sourceType: "x", sourceUrl: "https://x.com/mokultur/status/12345?s=20" }))
      .toBe("x:12345");
    expect(buildSourceKey({ sourceType: "x", sourceUrl: "https://twitter.com/mokultur/status/12345" }))
      .toBe("x:12345");
  });

  it("normalizes manual text before hashing", () => {
    const first = buildSourceKey({ sourceType: "text", sourceText: "  Berita   kultur\nterbaru " });
    const second = buildSourceKey({ sourceType: "text", sourceText: "Berita kultur terbaru" });

    expect(first).toBe(second);
    expect(first.startsWith("text:sha256:")).toBe(true);
  });

  it("hashes identical uploads to the same source key", () => {
    const first = buildSourceKey({ sourceType: "upload", uploadBytes: Buffer.from("same-video") });
    const second = buildSourceKey({ sourceType: "upload", uploadBytes: Buffer.from("same-video") });

    expect(first).toBe(second);
    expect(first.startsWith("upload:sha256:")).toBe(true);
  });

  it("derives an initial title without requiring a content title", () => {
    // Links have no name until the AI or a person gives one (0045); the UI shows "X Post 12345".
    expect(deriveInitialTitle({ sourceType: "x", sourceUrl: "https://x.com/mokultur/status/12345" }))
      .toBeNull();
    expect(deriveInitialTitle({ sourceType: "upload", originalFilename: "launch-trailer.mp4" }))
      .toBe("launch-trailer");
    expect(deriveInitialTitle({ sourceType: "text", sourceText: "Judul berita\nIsi berita" }))
      .toBe("Judul berita");
  });
});

describe("automatic content preparation decisions", () => {
  it("uses only the first video as the primary Reels asset", () => {
    const primary = selectPrimaryVideo([
      { id: "image-1", type: "image" },
      { id: "video-1", type: "video" },
      { id: "video-2", type: "video" },
    ]);

    expect(primary?.id).toBe("video-1");
  });

  it("requires editorial context for uploads without source text", () => {
    expect(() => requireUploadContext({ sourceType: "upload" })).toThrow("Editorial Context");
    expect(() => requireUploadContext({ sourceType: "upload", context: "Bahas momen utama video" })).not.toThrow();
    expect(() => requireUploadContext({ sourceType: "text", sourceText: "Materi berita" })).not.toThrow();
  });

  it("maps processing outcomes to the correct content status", () => {
    expect(getContentCompletionStatus({ hasVideo: true, captionSucceeded: true })).toBe("editing");
    expect(getContentCompletionStatus({ hasVideo: false, captionSucceeded: true })).toBe("caption_ready");
    expect(getContentCompletionStatus({ hasVideo: true, captionSucceeded: false })).toBe("caption_failed");
  });

  it("detects uploaded videos even when the browser omits a MIME type", () => {
    expect(inferMediaType("", "clip.MP4")).toBe("video");
    expect(inferMediaType("image/webp", "cover.webp")).toBe("image");
    expect(inferMediaType("application/pdf", "brief.pdf")).toBe("document");
  });
});
