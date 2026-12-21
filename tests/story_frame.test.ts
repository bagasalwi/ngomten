import { describe, expect, test } from "bun:test";
import { storyVideoReason } from "../apps/web/src/lib/story-frame";

// Buat post → Story: why "Video yang sama" is off for this post, in one line.
describe("storyVideoReason", () => {
  const reel = (duration: number, bytes = 20_000_000) => ({ storageKey: "c/r.mp4", mimeType: "video/mp4", duration, bytes });
  test("a fitting Reels has no reason", () => {
    expect(storyVideoReason("reels", reel(30))).toBe("");
  });
  test("too long, too short, too big, not a video", () => {
    expect(storyVideoReason("reels", reel(108))).toBe("Video ini 108 detik; Story maksimal 60 detik, jadi pakai kartu.");
    expect(storyVideoReason("reels", reel(2))).toBe("Video ini 2 detik; Story minimal 3 detik, jadi pakai kartu.");
    expect(storyVideoReason("video", reel(30, 120 * 1024 * 1024))).toBe("Video ini 120 MB; Story maksimal 100 MB, jadi pakai kartu.");
    expect(storyVideoReason("photo", { storageKey: "a.png", mimeType: "image/png" })).toBe("Hanya untuk Reels atau video.");
    expect(storyVideoReason("carousel", reel(30))).toBe("Hanya untuk Reels atau video.");
  });
});
