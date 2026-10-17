import { describe, expect, test } from "bun:test";
import { EASY_UPLOAD_LIMITS, isImageFile, isVideoFile, uploadLimitError } from "../apps/web/src/lib/upload-limits";

describe("upload limits", () => {
  const file = (name: string, type: string, size = 1000) => ({ name, type, size });

  test("files within the limits pass", () => {
    expect(uploadLimitError([])).toBeNull();
    expect(uploadLimitError([file("a.png", "image/png")])).toBeNull();
    expect(uploadLimitError([file("a.mp4", "video/mp4", 30 * 1024 * 1024)])).toBeNull();
  });

  test("videos up to 95 MB, images up to 20 MB, 10 files, 95 MB in total", () => {
    expect(uploadLimitError([file("a.mp4", "video/mp4", 96 * 1024 * 1024)])).toContain("95 MB");
    expect(uploadLimitError([file("a.jpg", "image/jpeg", 21 * 1024 * 1024)])).toContain("20 MB");
    expect(uploadLimitError(Array.from({ length: EASY_UPLOAD_LIMITS.files + 1 }, (_, i) => file(`${i}.png`, "image/png")))).toContain("10 file");
    expect(uploadLimitError(Array.from({ length: 6 }, (_, i) => file(`${i}.jpg`, "image/jpeg", 19 * 1024 * 1024)))).toContain("Total");
  });

  test("the kind comes from the type, else the extension", () => {
    expect(isVideoFile({ name: "clip.MOV", type: "" })).toBe(true);
    expect(isVideoFile({ name: "a.png", type: "image/png" })).toBe(false);
    expect(isImageFile({ name: "photo.webp", type: "" })).toBe(true);
    expect(isImageFile({ name: "clip.mp4", type: "video/mp4" })).toBe(false);
  });
});
