import { describe, expect, test } from "bun:test";
import { recycledKey, remapIds } from "../apps/web/src/lib/server/content-recycle";

describe("Daur ulang", () => {
  test("media keys move to the new content's folder", () => {
    expect(recycledKey("content/cnt_1/source/video.mp4", "cnt_1", "cnt_2")).toBe("content/cnt_2/source/video.mp4");
    expect(recycledKey("content/cnt_1/outputs/out_9/slot.webp", "cnt_1", "cnt_2")).toBe("content/cnt_2/outputs/out_9/slot.webp");
    const outside = recycledKey("social/ws/upload.jpg", "cnt_1", "cnt_2");
    expect(outside).toMatch(/^content\/cnt_2\/recycled\/[a-z0-9]+-upload\.jpg$/);
    expect(recycledKey("other/ws/upload.jpg", "cnt_1", "cnt_2")).not.toBe(outside);
  });

  test("ids inside configs and pages are replaced, longest first", () => {
    const ids = new Map([["ast_1", "ast_new1"], ["ast_10", "ast_new10"], ["content/cnt_1/a.png", "content/cnt_2/a.png"]]);
    const config = { mediaAssetId: "ast_10", sourceAssetIds: ["ast_1", "ast_10"], images: { primary: "/api/storage/content/cnt_1/a.png" }, headline: "Judul" };
    expect(remapIds(config, ids)).toEqual({ mediaAssetId: "ast_new10", sourceAssetIds: ["ast_new1", "ast_new10"], images: { primary: "/api/storage/content/cnt_2/a.png" }, headline: "Judul" });
    expect(remapIds(null, ids)).toBe(null);
  });
});
